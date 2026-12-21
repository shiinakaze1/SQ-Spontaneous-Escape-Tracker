<?php
declare(strict_types=1);

namespace Escapes;

/** Writes to a rotating log file and, under cron, keeps quiet on stdout. */
final class Logger
{
    /** @var list<string> */
    private array $lines = [];

    public function __construct(
        private string $file,
        private bool $echoToStdout = false,
    ) {}

    public function info(string $msg): void  { $this->write('INFO', $msg); }
    public function warn(string $msg): void  { $this->write('WARN', $msg); }
    public function error(string $msg): void { $this->write('ERROR', $msg); }

    private function write(string $level, string $msg): void
    {
        $line = sprintf('[%s] %-5s %s', date('Y-m-d H:i:s'), $level, $msg);
        $this->lines[] = $line;
        if ($this->echoToStdout) {
            fwrite($level === 'ERROR' ? STDERR : STDOUT, $line . PHP_EOL);
        }
        $dir = dirname($this->file);
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        @file_put_contents($this->file, $line . PHP_EOL, FILE_APPEND | LOCK_EX);
        if (@filesize($this->file) > 2_000_000) {
            @rename($this->file, $this->file . '.1');
        }
    }

    public function transcript(): string
    {
        return implode(PHP_EOL, $this->lines);
    }
}
