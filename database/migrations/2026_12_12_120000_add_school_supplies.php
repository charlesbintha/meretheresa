<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    private const KEY = ['student_id', 'academic_year_id', 'kind', 'month'];

    public function up(): void
    {
        Schema::table('school_charges', function (Blueprint $table) {
            $table->string('description')->nullable();
            // NULL allows independent purchases. Recurring charges keep their unique monthly key.
            $table->boolean('monthly_unique')->nullable()->default(true);
            $table->unique([...self::KEY, 'monthly_unique'], 'school_charge_monthly_unique');
        });
        Schema::table('school_charges', fn (Blueprint $table) => $table->dropUnique('school_charge_unique'));
    }

    public function down(): void
    {
        if (DB::table('school_charges')->where('kind', 'supplies')->exists()) {
            throw new RuntimeException('Des fournitures existent encore. Annulation impossible sans perte de données.');
        }
        Schema::table('school_charges', fn (Blueprint $table) => $table->unique(self::KEY, 'school_charge_unique'));
        Schema::table('school_charges', function (Blueprint $table) {
            $table->dropUnique('school_charge_monthly_unique');
            $table->dropColumn(['monthly_unique', 'description']);
        });
    }
};
