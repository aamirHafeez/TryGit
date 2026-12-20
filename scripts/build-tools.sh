#!/usr/bin/env bash
# Rebuild the two bundled command modules with the pinned Go distribution.
set -euo pipefail
cd "$(dirname "$0")/../tools/gojq"
export GOWORK=off GOTOOLCHAIN=local GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0
if [[ "$(go env GOVERSION)" != go1.27.5 ]]; then
  echo 'Install Go 1.27.5 to reproduce the release binaries.' >&2
  exit 1
fi
go mod download
go mod verify
go build -trimpath -ldflags="-s -w" -o ../gofmt.wasm cmd/gofmt
go build -mod=readonly -trimpath -ldflags="-s -w" -o ../gojq.wasm github.com/itchyny/gojq/cmd/gojq
gojq="$(go list -m -f '{{.Dir}}' github.com/itchyny/gojq)"
install -m 644 "$gojq/README.md" README.md
install -m 644 "$gojq/LICENSE" LICENSE
{
  echo 'Go standard library and gofmt'
  cat "$(go env GOROOT)/LICENSE"
  while read -r name version dir; do
    printf '\n%s %s\n\n' "$name" "$version"
    cat "$dir/LICENSE"
    if [[ -f "$dir/NOTICE" ]]; then cat "$dir/NOTICE"; fi
  done < <(go list -m -f '{{if and (not .Main) .Dir}}{{.Path}} {{.Version}} {{.Dir}}{{end}}' all)
} > ../../public/go-notices.txt
