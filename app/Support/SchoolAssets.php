<?php

namespace App\Support;

use Illuminate\Support\Facades\File;

final class SchoolAssets
{
    // Preserve script registration and CSS cascade order.
    private const SOURCES = [
        'css' => ['styles.css', 'accounts.css', 'reports.css', 'billing.css', 'student-profile.css', 'monthly-invoices.css', 'school-reports.css'],
        'js' => ['icons.js', 'data.js', 'ui.js', 'dashboard-dates.js', 'views.js', 'app.js', 'interactions.js', 'accounts.js', 'reports.js', 'server.js', 'billing.js', 'staff.js', 'student-profile.js', 'exports.js', 'monthly-invoices.js', 'school-reports.js', 'accounting-reports.js', 'accounting.js', 'table-sort.js', 'student-search.js', 'expenses.js'],
    ];

    public static function files(string $type): array
    {
        $sources = self::SOURCES[$type];
        $paths = array_map(fn ($name) => public_path('template/'.$name), $sources);
        $content = implode($type === 'js' ? "\n;\n" : "\n", array_map('file_get_contents', $paths));
        $filename = 'template/school-'.substr(hash('sha256', $content), 0, 20).'.'.$type;
        $path = public_path($filename);
        if (!is_file($path)) {
            try {
                File::replace($path, $content, 0644);
            } catch (\Throwable $exception) {
                report($exception);
                return array_map(fn ($file) => 'template/'.$file.'?v='.filemtime(public_path('template/'.$file)), $sources);
            }
        }
        return [$filename];
    }
}
