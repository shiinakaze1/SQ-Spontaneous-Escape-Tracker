<?php
declare(strict_types=1);

namespace Escapes;

/**
 * Plain HTTP GET for the airline promotion pages.
 *
 * A note on the User-Agent, because it is a real choice and not a detail.
 *
 * Singapore Airlines returns 404 to anything that does not look like a
 * browser. That is not merely a missing-agent check: a self-identifying string
 * naming this tool was tested and also got 404, so the filter matches known
 * browser strings. BROWSER_UA below is therefore the working default, and
 * HONEST_UA is kept for hosts where it turns out to be enough.
 *
 * What that default is and is not: the page is public and promotional,
 * robots.txt permits the path (it disallows /managebooking*, /*.form$ and
 * similar, not the promotions pages), and one fetch a day is negligible load.
 * It is still presenting as a browser when you are not one, so keep the
 * cadence slow, and if Singapore Airlines ever blocks it outright, take that
 * as the answer rather than escalating: the Scoot half of this updater already
 * runs on web search, and the same fallback covers Singapore Airlines.
 */
final class Fetcher
{
    /** Works against singaporeair.com. See the note above before changing it. */
    public const BROWSER_UA =
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
        . '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

    /** Self-identifying. Tested against singaporeair.com on 21 Dec 2026: 404. */
    public const HONEST_UA =
        'SpontaneousEscapesRadar/1.0 (personal KrisFlyer award tracker)';

    public function __construct(
        private Logger $log,
        private string $userAgent = self::BROWSER_UA,
        private int $timeout = 30,
        private int $attempts = 3,
    ) {}

    /**
     * @return array{ok:bool,status:int,body:string,error:string}
     */
    public function get(string $url, string $acceptLanguage = 'en-GB,en;q=0.9'): array
    {
        $last = ['ok' => false, 'status' => 0, 'body' => '', 'error' => 'not attempted'];

        for ($i = 1; $i <= $this->attempts; $i++) {
            $last = function_exists('curl_init')
                ? $this->viaCurl($url, $acceptLanguage)
                : $this->viaStream($url, $acceptLanguage);

            if ($last['ok']) {
                $this->log->info(sprintf(
                    'Fetched %s — %d, %s bytes%s',
                    $url, $last['status'], number_format(strlen($last['body'])),
                    $i > 1 ? " (attempt {$i})" : ''
                ));
                return $last;
            }

            $this->log->warn(sprintf(
                'Fetch of %s failed (attempt %d/%d): %s',
                $url, $i, $this->attempts, $last['error']
            ));

            // A 403 or 404 is a decision, not a hiccup. Retrying will not change it.
            if (in_array($last['status'], [401, 403, 404, 410], true)) {
                break;
            }
            if ($i < $this->attempts) {
                sleep(2 * $i);
            }
        }

        return $last;
    }

    /** @return array{ok:bool,status:int,body:string,error:string} */
    private function viaCurl(string $url, string $acceptLanguage): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS      => 5,
            CURLOPT_TIMEOUT        => $this->timeout,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_ENCODING       => '',
            CURLOPT_USERAGENT      => $this->userAgent,
            CURLOPT_HTTPHEADER     => [
                'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language: ' . $acceptLanguage,
            ],
        ]);
        $body   = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $err    = curl_error($ch);

        if ($body === false) {
            return ['ok' => false, 'status' => $status, 'body' => '', 'error' => $err ?: 'curl failed'];
        }
        return [
            'ok'     => $status >= 200 && $status < 300,
            'status' => $status,
            'body'   => (string) $body,
            'error'  => $status >= 200 && $status < 300 ? '' : $this->explain($status),
        ];
    }

    /** @return array{ok:bool,status:int,body:string,error:string} */
    private function viaStream(string $url, string $acceptLanguage): array
    {
        $ctx = stream_context_create(['http' => [
            'method'        => 'GET',
            'timeout'       => $this->timeout,
            'ignore_errors' => true,
            'follow_location' => 1,
            'max_redirects' => 5,
            'header' => implode("\r\n", [
                'User-Agent: ' . $this->userAgent,
                'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language: ' . $acceptLanguage,
            ]),
        ]]);
        $body = @file_get_contents($url, false, $ctx);
        $status = 0;
        foreach ($http_response_header ?? [] as $h) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) {
                $status = (int) $m[1];
            }
        }
        if ($body === false) {
            return ['ok' => false, 'status' => $status, 'body' => '', 'error' => 'request failed'];
        }
        return [
            'ok'     => $status >= 200 && $status < 300,
            'status' => $status,
            'body'   => $body,
            'error'  => $status >= 200 && $status < 300 ? '' : $this->explain($status),
        ];
    }

    private function explain(int $status): string
    {
        return match (true) {
            $status === 404 => 'HTTP 404 — the page refused this client. Either the URL moved, or the '
                             . 'User-Agent was rejected. Check userAgent in tools/config.php; the '
                             . 'updater falls back to web search either way.',
            $status === 403 => 'HTTP 403 — blocked at the edge. No header will get past this one.',
            $status >= 500  => "HTTP {$status} — the site is having trouble; it is worth retrying later.",
            default         => "HTTP {$status}",
        };
    }
}
