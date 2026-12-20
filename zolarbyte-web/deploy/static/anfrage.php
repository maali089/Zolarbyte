<?php
/**
 * Formularversand für die statische Fassung auf dem Webspace.
 * Gleiche Prüfregeln wie src/lib/validation.ts. Antwortet mit JSON
 * im selben Format wie die Vercel-Route (/api/contact).
 * Empfänger und Absender unten anpassen, falls nötig.
 */

const RECIPIENT = 'info@zolarbyte.de';
const SENDER = 'website@zolarbyte.de';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function reply(int $status, array $body): void {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    reply(405, ['ok' => false, 'error' => 'method']);
}

// Nur Anfragen von der eigenen Seite annehmen
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = $_SERVER['HTTP_HOST'] ?? '';
if ($origin !== '' && parse_url($origin, PHP_URL_HOST) !== $host) {
    reply(403, ['ok' => false, 'error' => 'invalid']);
}

$raw = file_get_contents('php://input', false, null, 0, 20000);
$body = json_decode($raw ?: '', true);
if (!is_array($body)) {
    reply(400, ['ok' => false, 'error' => 'invalid']);
}

function str($v, int $max = 5000): string {
    return is_string($v) ? mb_substr($v, 0, $max) : '';
}

// Honeypot: von Bots ausgefüllt, für Menschen unsichtbar
if (str($body['website'] ?? '') !== '') {
    reply(400, ['ok' => false, 'error' => 'invalid']);
}

$in = [
    'interest' => str($body['interest'] ?? '', 40),
    'building' => str($body['building'] ?? '', 80),
    'location' => trim(str($body['location'] ?? '', 200)),
    'stage' => str($body['stage'] ?? '', 80),
    'name' => trim(str($body['name'] ?? '', 200)),
    'email' => trim(str($body['email'] ?? '', 200)),
    'phone' => trim(str($body['phone'] ?? '', 50)),
    'message' => trim(str($body['message'] ?? '', 6000)),
    'calc' => trim(str($body['calc'] ?? '', 4500)),
];

$interests = [
    'photovoltaik' => 'Photovoltaik',
    'waermepumpe' => 'Wärmepumpe',
    'stromspeicher' => 'Stromspeicher',
    'kombination' => 'Kombination',
    'elektrotechnik' => 'Elektrotechnik / Sonstiges',
];
$buildings = ['Einfamilienhaus', 'Doppel- oder Reihenhaus', 'Mehrfamilienhaus', 'Gewerbe', 'Sonstiges'];
$stages = ['Ich informiere mich', 'Konkrete Planung (nächste Monate)', 'Bestehende Anlage erweitern', 'Angebot liegt vor, Zweitmeinung'];

$e = [];
if (!isset($interests[$in['interest']])) $e['interest'] = 'Bitte wählen Sie aus, worum es geht.';
if ($in['building'] !== '' && !in_array($in['building'], $buildings, true)) $e['building'] = 'Bitte wählen Sie eine Gebäudeart aus der Liste.';
if ($in['stage'] !== '' && !in_array($in['stage'], $stages, true)) $e['stage'] = 'Bitte wählen Sie einen Projektstand aus der Liste.';
if (mb_strlen($in['location']) > 120) $e['location'] = 'Bitte geben Sie nur PLZ und Ort an.';
if (mb_strlen($in['name']) < 2) $e['name'] = 'Bitte geben Sie Ihren Namen an.';
if (!preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u', $in['email']) || preg_match('/[\r\n]/', $in['email'])) $e['email'] = 'Bitte geben Sie eine gültige E-Mail-Adresse an.';
if ($in['phone'] !== '' && !preg_match('/^[+\d][\d\s\/()-]{5,}$/', $in['phone'])) $e['phone'] = 'Bitte prüfen Sie die Telefonnummer (nur Ziffern, Leerzeichen, +, / und -).';
if (mb_strlen($in['message']) > 5000) $e['message'] = 'Die Nachricht ist zu lang (max. 5.000 Zeichen).';
if (mb_strlen($in['calc']) > 4000) $e['calc'] = 'Die Rechner-Zusammenfassung ist zu lang.';
if ($e) {
    reply(422, ['ok' => false, 'error' => 'validation', 'errors' => $e]);
}

$dash = fn(string $v) => $v === '' ? '–' : $v;
$lines = [
    'Neue Projektanfrage über zolarbyte.de',
    '',
    'Interesse: ' . $interests[$in['interest']],
    'Gebäude: ' . $dash($in['building']),
    'Standort: ' . $dash($in['location']),
    'Projektstand: ' . $dash($in['stage']),
    '',
    'Name: ' . $in['name'],
    'E-Mail: ' . $in['email'],
    'Telefon: ' . $dash($in['phone']),
    '',
    'Nachricht:',
    $dash($in['message']),
];
if ($in['calc'] !== '') {
    $lines[] = '';
    $lines[] = '--- Vom Absender freigegebene Angaben aus dem Förderrechner ---';
    $lines[] = $in['calc'];
}
$text = implode("\r\n", $lines);

$subject = '=?UTF-8?B?' . base64_encode('Projektanfrage: ' . $interests[$in['interest']] . ' – ' . $in['name']) . '?=';
$headers = implode("\r\n", [
    'From: ZOLARBYTE ENERGY Website <' . SENDER . '>',
    'Reply-To: ' . $in['email'],
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
]);

$sent = mail(RECIPIENT, $subject, $text, $headers, '-f' . SENDER);
if (!$sent) {
    reply(502, ['ok' => false, 'error' => 'send_failed']);
}
reply(200, ['ok' => true]);
