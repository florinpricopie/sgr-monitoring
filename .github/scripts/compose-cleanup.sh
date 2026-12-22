# Sourced by the two isolated test runners. Each supplies its own compose function.
cleanup() {
  result=$?
  if [ "$result" -ne 0 ] && [ -n "${SGR_DIAGNOSTICS:-}" ]; then
    # Keep bounded diagnostic output only. Never dump Compose config or environment.
    mkdir -p "$SGR_DIAGNOSTICS" && {
      compose ps -a --format '{{.Service}} {{.State}} {{.Health}} {{.ExitCode}}'
      compose logs --no-color --tail 150 2>&1 | awk '
        {
          line = tolower($0)
          if (line ~ /password|secret|token|key|authorization|cookie|credentials|postgresql:|@/) next
          if (line ~ /error|warn|fail|timeout|exception|denied|refused|unhealthy|exited/) print substr($0,1,500)
        }'
    } > "$SGR_DIAGNOSTICS/compose.log" || echo "Could not capture Compose diagnostics" >&2
  fi
  compose down --volumes --rmi local || result=1
  exit "$result"
}
trap cleanup EXIT
