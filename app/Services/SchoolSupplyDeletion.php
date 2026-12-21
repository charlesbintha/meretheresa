<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class SchoolSupplyDeletion
{
    // All commands share the SchoolStore transaction and settings lock.
    public function execute(string $action, array $payload, int $id, User $actor, int $year): int
    {
        $requests = DB::table('school_supply_deletion_requests')->where('academic_year_id', $year);
        $admin = $actor->isSchoolAdministrator();
        $new = $action === 'supply-delete';
        if (!$new) {
            abort_unless($admin, 403);
            $request = (clone $requests)->find($id) ?? abort(404);
            abort_unless($request->status === 'pending', 422, 'Cette demande a déjà été traitée.');
        }
        $charge = DB::table('school_charges')->where('academic_year_id', $year)->where('kind', 'supplies')
            ->lockForUpdate()->find($new ? $id : $request->charge_id) ?? abort(404);
        $reject = $action === 'supply-delete-reject';
        if (!$reject) {
            abort_if(DB::table('school_receipts')->where('charge_id', $charge->id)->exists(), 422,
                'Un règlement est lié à cette fourniture. Traitez d’abord le règlement dans Détails.');
        }
        if ($new) {
            $existing = (clone $requests)->where('charge_id', $id)->where('status', 'pending')->value('id');
            if ($existing) {
                abort_if($admin, 409, 'Une demande existe déjà. Examinez-la avant de supprimer.');
                return $existing;
            }
            $reason = Validator::make($payload, ['reason' => ($admin ? 'nullable' : 'required').'|string|max:500'])->validate();
            $id = DB::table('school_supply_deletion_requests')->insertGetId([
                'charge_id' => $charge->id, 'academic_year_id' => $year, 'requested_by' => $actor->id,
                'reason' => $reason['reason'] ?? 'Suppression directe par un administrateur',
                'charge_snapshot' => json_encode($charge, JSON_THROW_ON_ERROR),
                'created_at' => now(), 'updated_at' => now(),
            ]);
            if (!$admin) {
                return $id;
            }
        }
        if (!$reject) {
            DB::table('school_charges')->where('id', $charge->id)->delete();
        }
        $requests->where('id', $id)->update([
            'status' => $reject ? 'rejected' : 'approved', 'decided_by' => $actor->id,
            'decided_at' => now(), 'updated_at' => now(),
        ]);
        return $id;
    }
}
