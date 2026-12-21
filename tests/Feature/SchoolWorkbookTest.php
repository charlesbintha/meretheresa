<?php
namespace Tests\Feature;
use App\Models\User;
use App\Services\SchoolBilling;
use App\Services\SchoolWorkbookImporter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
class SchoolWorkbookTest extends TestCase {
    use RefreshDatabase;
    private function manifest(): array {return ['format'=>1,'year'=>'2026-2027','sourceHash'=>str_repeat('a',64),'excluded'=>[],'corrections'=>[],'students'=>[['order'=>1,'class'=>'CM1','firstName'=>'Élève','lastName'=>'Test','date'=>null,'rawDate'=>'2023-09-10','sourceRegistrationBalance'=>0,'subscriptions'=>[['kind'=>'transport','zone'=>'ZONE 1','trip'=>'round_trip']],'receipts'=>[['kind'=>'tuition','month'=>'2026-10','amount'=>7500,'date'=>null,'rawDate'=>null,'reference'=>null,'label'=>'Scolarité octobre','source'=>'CLASSE!I2']]]]];}
    private function admin(): User {$u=User::factory()->create();$u->forceFill(['is_school_admin'=>true])->save();$this->actingAs($u);return $u;}
    private function command($action,$payload,$id=null){return $this->postJson('/school-api/commands',['action'=>$action,'payload'=>$payload,'id'=>$id?(string)$id:null,'revision'=>(int)DB::table('school_settings')->value('revision')]);}
    public function test_import_preserves_years_and_amounts_is_idempotent_and_does_not_invent_personal_data(): void {
        DB::table('academic_years')->insert(['year_name'=>'2025-2026','start_date'=>'2025-10-01','end_date'=>'2026-06-30','is_current'=>true]);
        $data=$this->manifest();$result=app(SchoolWorkbookImporter::class)->import($data);
        $this->assertDatabaseCount('academic_years',2);$this->assertDatabaseHas('students',['matricule'=>'MAT-1','date_of_birth'=>null,'gender'=>null]);
        $this->assertDatabaseCount('school_receipts',1);$this->assertDatabaseHas('school_receipts',['amount'=>7500,'paid_at'=>null,'reference'=>null]);
        $this->assertSame(7,DB::table('school_charges')->where('kind','studies')->count());
        $this->assertDatabaseMissing('school_charges',['kind'=>'studies','month'=>'2027-06']);
        $this->assertDatabaseHas('school_charges',['kind'=>'tuition','month'=>'2027-02','amount'=>15000]);
        $this->assertDatabaseHas('school_charges',['kind'=>'transport_adhesion','amount'=>2500]);
        $this->assertTrue(app(SchoolWorkbookImporter::class)->import($data)['alreadyImported']);$this->assertDatabaseCount('students',1);
    }
    public function test_pre_school_has_no_studies_and_excluded_matricule_cannot_be_imported(): void {
        $data=$this->manifest();$data['students'][0]['class']='MS';app(SchoolWorkbookImporter::class)->import($data);
        $this->assertSame(0,DB::table('school_charges')->where('kind','studies')->count());
        $data['students'][0]['order']=678;$this->expectException(\Illuminate\Validation\ValidationException::class);app(SchoolWorkbookImporter::class)->import($data);
    }
    public function test_receipt_correction_waiver_and_permissions(): void {
        app(SchoolWorkbookImporter::class)->import($this->manifest());$this->admin();$c=DB::table('school_charges')->where('kind','tuition')->where('month','2026-10')->first();$r=DB::table('school_receipts')->first();
        $this->command('billing-receipt',['chargeId'=>$c->id,'amount'=>7500,'date'=>'2026-10-02','reference'=>'RECU-1','label'=>'Scolarité','requestKey'=>(string)\Illuminate\Support\Str::uuid()],$r->id)->assertOk();
        $this->assertDatabaseCount('school_receipts',1);$this->assertDatabaseHas('school_receipts',['reference'=>'RECU-1']);
        $this->command('billing-waiver',['amount'=>7500,'reason'=>'Exonération validée'],$c->id)->assertOk();
        $this->command('billing-waiver',['amount'=>16000,'reason'=>'Trop'],$c->id)->assertUnprocessable();
        $this->command('payment',[])->assertUnprocessable();
        $role=DB::table('school_roles')->where('name','Secrétariat')->first();$u=User::factory()->create(['school_role_id'=>$role->id]);$this->actingAs($u);
        $this->command('billing-waiver',['amount'=>0,'reason'=>'Fraude'],$c->id)->assertForbidden();
        $this->getJson('/school-api/state')->assertOk()->assertJsonCount(0,'billing.receipts')->assertJsonCount(0,'billing.charges');
    }
    public function test_receipt_deletion_requires_admin_and_preserves_the_accounting_audit(): void
    {
        app(SchoolWorkbookImporter::class)->import($this->manifest());
        $admin = $this->admin();
        $receipt = DB::table('school_receipts')->first();
        $role = DB::table('school_roles')->where('name', 'Comptabilité')->value('id');
        $accountant = User::factory()->create(['school_role_id' => $role]);
        $this->actingAs($accountant);
        $request = $this->command('billing-delete-request', ['reason' => 'Saisie en double'], $receipt->id)
            ->assertOk()->assertJsonCount(1, 'state.billing.deletionRequests')->assertJsonCount(1, 'state.billing.receipts')->json('recordId');
        $this->command('billing-delete-request', ['reason' => 'Saisie en double'], $receipt->id)->assertOk()->assertJsonPath('recordId', $request);
        $this->command('billing-delete-approve', [], $request)->assertForbidden();
        $this->actingAs($admin);
        $this->command('billing-delete-reject', [], $request)->assertOk()->assertJsonCount(0, 'state.billing.deletionRequests');
        $this->assertDatabaseHas('school_receipts', ['id' => $receipt->id]);

        $request = $this->command('billing-delete-request', ['reason' => 'Vérification du doublon'], $receipt->id)->assertOk()->json('recordId');
        $entry = DB::table('accounting_entries')->insertGetId([
            'year_id' => DB::table('accounting_years')->value('id'), 'journal' => 'CA',
            'memo' => 'Paiement', 'status' => 'posted', 'source_key' => 'school_receipts:'.$receipt->id,
        ]);
        $this->command('billing-delete-approve', [], $request)->assertUnprocessable();
        $this->assertDatabaseHas('school_receipt_deletion_requests', ['id' => $request, 'status' => 'pending']);
        DB::table('accounting_entries')->insert([
            'year_id' => DB::table('accounting_years')->value('id'), 'journal' => 'OD',
            'memo' => 'Contrepassation', 'status' => 'posted', 'reversal_of' => $entry,
        ]);
        $this->command('billing-delete-approve', [], $request)->assertOk()
            ->assertJsonCount(0, 'state.billing.receipts')->assertJsonCount(0, 'state.payments');
        $this->assertDatabaseHas('school_receipt_deletion_requests', ['id' => $request, 'status' => 'approved', 'decided_by' => $admin->id]);
        $this->assertDatabaseHas('accounting_entries', ['id' => $entry, 'status' => 'posted']);
        $this->assertDatabaseMissing('school_receipts', ['id' => $receipt->id]);
    }

    public function test_service_stop_preserves_paid_months_and_supplement_adds_a_separate_charge(): void
    {
        app(SchoolWorkbookImporter::class)->import($this->manifest());
        $this->admin();
        $membership = DB::table('school_service_memberships')->where('kind', 'transport')->first();
        $paid = DB::table('school_charges')->where('kind', 'transport')->where('month', '2027-01')->first();
        DB::table('school_receipts')->insert(['charge_id' => $paid->id, 'amount' => 1000, 'label' => 'Acompte']);
        $this->command('billing-service-stop', ['month' => '2026-12'], $membership->id)->assertOk();
        $this->assertDatabaseHas('school_service_memberships', ['id' => $membership->id, 'stop_month' => '2026-12', 'active' => false]);
        $this->assertDatabaseMissing('school_charges', ['kind' => 'transport', 'month' => '2026-12']);
        $this->assertDatabaseHas('school_charges', ['id' => $paid->id]);
        $this->assertDatabaseHas('school_charges', ['kind' => 'transport', 'month' => '2026-11']);
        $this->assertDatabaseHas('school_charges', ['kind' => 'tuition', 'month' => '2026-12']);
        $this->command('billing-supplement', ['studentId' => $membership->student_id, 'amount' => 5000, 'date' => '2026-11-27'])->assertOk();
        $this->assertDatabaseHas('school_charges', ['kind' => 'supplement', 'month' => '2026-11', 'amount' => 5000]);
    }

    public function test_stale_revision_accepts_independent_receipts_but_detects_a_changed_balance(): void
    {
        app(SchoolWorkbookImporter::class)->import($this->manifest());
        $this->admin();
        $charges = DB::table('school_charges')->where('kind', 'tuition')->whereIn('month', ['2026-11', '2026-12'])->get();
        $revision = DB::table('school_settings')->value('revision');
        $submit = fn ($charge) => $this->postJson('/school-api/commands', [
            'action' => 'billing-receipt', 'revision' => $revision, 'activeYear' => $charge->academic_year_id,
            'payload' => [
                'chargeId' => $charge->id, 'amount' => 1000, 'label' => 'Scolarité',
                'requestKey' => (string) \Illuminate\Support\Str::uuid(), 'expectedBalance' => $charge->amount,
            ],
        ]);
        $submit($charges[0])->assertOk();
        $this->admin();
        $submit($charges[1])->assertOk();
        $submit($charges[0])->assertConflict();
    }

    public function test_out_of_zone_single_trip_requires_a_manual_price(): void {
        app(SchoolWorkbookImporter::class)->import($this->manifest());$this->admin();$sid=DB::table('students')->value('id');
        $v=['studentId'=>$sid,'kind'=>'transport','active'=>true,'zone'=>'HORS ZONE','trip'=>'return'];
        $this->command('billing-membership',$v)->assertUnprocessable();
        $this->command('billing-membership',$v+['monthlyFee'=>9000])->assertOk();
        $this->assertDatabaseHas('school_service_memberships',['zone'=>'HORS ZONE','trip'=>'return','monthly_fee'=>9000]);
    }

    public function test_supplies_are_individually_payable_even_with_the_same_month(): void
    {
        app(SchoolWorkbookImporter::class)->import($this->manifest());
        $this->admin();
        $data = ['studentId'=>DB::table('students')->value('id'), 'amount'=>3500, 'date'=>'2026-12-10'];
        $this->command('billing-supplies', $data)->assertStatus(422);
        foreach (['Cahiers', 'Livres'] as $description) {
            $this->command('billing-supplies', $data + compact('description'))->assertOk();
        }
        $charges = DB::table('school_charges')->where('kind', 'supplies')->where('month', '2026-12')->pluck('id', 'description');
        $this->assertCount(2, $charges);
        $pay = fn ($amount) => $this->command('billing-receipt', [
            'chargeId'=>$charges['Cahiers'], 'amount'=>$amount, 'label'=>'Fournitures',
            'requestKey'=>(string)\Illuminate\Support\Str::uuid(),
        ]);
        $pay(1500)->assertOk();
        $pay(2001)->assertStatus(422);
        $pay(2000)->assertOk();
        $this->assertDatabaseMissing('school_receipts', ['charge_id'=>$charges['Livres']]);
        $this->getJson('/school-api/state')->assertOk()->assertJsonFragment(['description'=>'Cahiers']);
    }

    public function test_compact_state_preserves_billing_rows_and_respects_compression_preferences(): void
    {
        app(SchoolWorkbookImporter::class)->import($this->manifest());
        $this->admin();
        $normal = $this->getJson('/school-api/state')->assertOk()->json();
        $url = '/school-api/state?format=compact';
        $compact = $this->getJson($url, ['Accept-Encoding'=>'gzip;q=0'])->assertOk()->assertHeaderMissing('Content-Encoding')->json();
        foreach (['charges','receipts'] as $key) {
            $columns = $compact['billing']['columns'][$key];
            $rows = array_map(fn ($row) => array_combine($columns, $row), $compact['billing'][$key]);
            $this->assertSame($normal['billing'][$key], $rows);
        }
        DB::table('school_charges')->update(['waiver_reason'=>str_repeat('a', 490)]);
        $compressed = $this->getJson($url, ['Accept-Encoding'=>'gzip'])->assertOk()->assertHeader('Content-Encoding','gzip');
        $this->assertSame($compact['payments'], json_decode(gzdecode($compressed->getContent()), true)['payments']);
    }

    public function test_supply_deletion_is_reviewed_unless_admin_and_never_cascades_to_receipts(): void
    {
        app(SchoolWorkbookImporter::class)->import($this->manifest());
        $admin = $this->admin();
        $role = DB::table('school_roles')->where('name', 'Comptabilité')->value('id');
        $staff = User::factory()->create(['school_role_id' => $role]);
        $data = ['studentId'=>DB::table('students')->value('id'), 'amount'=>3000, 'date'=>'2026-12-01'];
        $create = fn ($name) => $this->command('billing-supplies', $data + ['description'=>$name])->assertOk()->json('recordId');
        $id = $create('Livres');
        $this->command('supply-delete', [], DB::table('school_charges')->where('kind','tuition')->value('id'))->assertNotFound();
        $this->actingAs($staff);
        $this->command('supply-delete', [], $id)->assertStatus(422);
        $ask = fn () => $this->command('supply-delete', ['reason'=>'Doublon'], $id)->assertOk()
            ->assertJsonCount(1, 'state.billing.supplyDeletions')->json('recordId');
        $request = $ask();
        $this->assertSame($request, $ask());
        $this->command('supply-delete-approve', [], $request)->assertForbidden();
        $pay = fn ($cid) => $this->command('billing-receipt', ['chargeId'=>$cid, 'amount'=>500,
            'label'=>'Fournitures', 'requestKey'=>(string)\Illuminate\Support\Str::uuid()]);
        $pay($id)->assertStatus(422);
        $this->actingAs($admin);
        $this->command('supply-delete-reject', [], $request)->assertOk();
        $this->assertDatabaseHas('school_charges', ['id'=>$id]);
        $this->actingAs($staff);
        $request = $ask();
        $this->actingAs($admin);
        $this->command('supply-delete-approve', [], $request)->assertOk()->assertJsonCount(0,'state.billing.supplyDeletions');
        $this->assertDatabaseMissing('school_charges', ['id'=>$id]);
        $direct = $create('Cahiers');
        $this->command('supply-delete', [], $direct)->assertOk();
        $this->assertDatabaseMissing('school_charges', ['id'=>$direct]);
        $this->assertDatabaseHas('school_supply_deletion_requests', ['charge_id'=>$direct,'status'=>'approved','decided_by'=>$admin->id]);
        $partial = $create('Stylos');
        $pay($partial)->assertOk();
        $this->command('supply-delete', [], $partial)->assertStatus(422);
        $this->assertDatabaseHas('school_receipts', ['charge_id'=>$partial, 'amount'=>500]);
    }
}
