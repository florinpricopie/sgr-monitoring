# Shared by the packaged demo and MQTT checks. The caller supplies the API base URL.
graphql_read() {
  local query=$1 id=${2:-}
  jq -nc --arg query "$query" --arg id "$id" '{query: $query, variables: {id: $id}}' |
    curl --max-time 5 -fsS --json @- "$base/graphql" |
    jq -e 'if .errors != null or .data == null then error("GraphQL read failed") else .data end'
}

read_device() {
  graphql_read '{ device(id: "sgr-01") { mode lastModeCommandId latestReading { measuredAt } } }' |
    jq -e '.device'
}

read_command() {
  graphql_read 'query Status($id: ID!) { command(deviceId: "sgr-01", commandId: $id) { status } }' "$1" |
    jq -e '.command'
}
