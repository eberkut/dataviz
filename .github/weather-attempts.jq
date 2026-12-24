# Accept one JSON array per API page. Only the latest inventory starts a batch.
($jobs | add) as $all |
($all | map(select(.name == "inventory")) | max_by(.run_attempt)) as $start |
if $start.conclusion != "success" or any($all[]; .run_id != $start.run_id)
then error("Need the successful inventory and job pages from one run") else . end |
"\($start.run_id)-\($start.run_attempt)" as $batch |
($all | map(select(.run_attempt >= $start.run_attempt)) | group_by(.name)
    | map({key: .[0].name, value: (sort_by(.run_attempt) |
        map({run_attempt, conclusion, started_at, completed_at}))}) | from_entries) as $history |
($artifacts | add | INDEX(.name)) as $files |
def evidence($name):
    $files[$name] |
    if . == null then "missing" elif .expired then "expired" else "present" end;
def reports($job):
    ($history[$job] // []) | map(. + {
        artifact: evidence("report-\($start.run_id)-\(.run_attempt)-\($job)")
    });
[ $inventory[0].groups[] as $code |
    (if (["29", "75", "973"] | index($code)) then "smoke" else "national" end) as $job |
    ($history["\($job) (\($code))"] // []) as $attempts |
    {code: $code, name: "\($job) (\($code))", attempts: $attempts,
     conclusion: ($attempts[-1].conclusion // "unmeasured"),
     artifact: evidence("group-\($batch)-\($job)-\($code)")}
] as $groups |
{batch: $batch, inventory: evidence("inventory-\($batch)"), groups: $groups,
 gaps: [$groups[] | select(.conclusion != "success" or .artifact != "present") | .code],
 unexpected: ($history | with_entries(select(.key as $name |
     ($name | test("^(smoke|national) [(]")) and ($groups | map(.name) | index($name) == null)))),
 validation: reports("validate-smoke"),
 collection: (reports("collect") | map(. + {
     candidate: evidence("weather-candidate-\($start.run_id)-\(.run_attempt)")
 }))}
