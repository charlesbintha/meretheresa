<?php

namespace App\Http\Controllers;

use App\Services\SchoolStore;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SchoolController extends Controller
{
    public function index()
    {
        return response()->view('school.app')->header('Cache-Control', 'no-store, private');
    }

    public function state(Request $r, SchoolStore $store)
    {
        $state = DB::transaction(fn () => $store->state($r->user()->id));

        return $this->schoolResponse($r, $state);
    }

    // Keep the ordinary JSON API available to older clients.
    private function schoolResponse(Request $request, array $payload)
    {
        if ($request->query('format') === 'compact') {
            $state = &$payload;
            if (isset($payload['state'])) {
                $state = &$payload['state'];
            }
            foreach (['charges', 'receipts'] as $key) {
                $rows = $state['billing'][$key] ?? [];
                if ($rows) {
                    // Each list comes from a fixed SQL projection, in the same order for every row.
                    $state['billing']['columns'][$key] = array_keys($rows[0]);
                    $state['billing'][$key] = array_map('array_values', $rows);
                }
            }
        }

        $response = response()->json($payload, 200, [
            'Cache-Control' => 'no-store, private', 'Vary' => 'Accept-Encoding',
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (!isset($payload['csrfToken']) && function_exists('gzencode') && !ini_get('zlib.output_compression')
            && \Symfony\Component\HttpFoundation\AcceptHeader::fromString($request->header('Accept-Encoding'))->get('gzip')?->getQuality() > 0 && strlen($response->getContent()) > 16384) {
            $compressed = gzencode($response->getContent(), 3);
            if ($compressed !== false) {
                return response($compressed, 200, [
                    'Content-Type' => 'application/json', 'Content-Encoding' => 'gzip',
                    'Cache-Control' => 'no-store, private', 'Vary' => 'Accept-Encoding',
                ]);
            }
        }

        return $response;
    }

    public function command(Request $r, SchoolStore $store)
    {
        $v = $r->validate(['action' => 'required|string|max:40', 'payload' => 'present|array', 'id' => 'nullable|string|max:100', 'revision' => 'required|integer|min:1', 'activeYear' => 'nullable|integer|min:1']);

        $result = $store->command($v['action'], $v['payload'], $v['id'] ?? null, $r->user()->id, $v['revision'], isset($v['activeYear']) ? (int) $v['activeYear'] : null);
        if (($v['action'] === 'account' && empty($v['id'])) || $v['action'] === 'account-welcome') {
            $result['welcomeEmail'] = app(\App\Services\SchoolWelcomeEmail::class)->send($result['recordId']);
            $result['state'] = $store->state($r->user()->id);
        }
        if ($v['action'] === 'profile') {
            $fresh = $r->user()->fresh();
            \Illuminate\Support\Facades\Auth::setUser($fresh);
            $r->session()->regenerate();
            $r->session()->put('school_auth_version', $fresh->auth_version);
            $result['csrfToken'] = $r->session()->token();
        }

        return $this->schoolResponse($r, $result);
    }
}
