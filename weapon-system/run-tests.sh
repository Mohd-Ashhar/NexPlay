#!/usr/bin/env bash
# Compiles the Unity project's C# (netstandard2.1, C# 9) and runs its NUnit tests, without Unity.
# Uses a local .NET SDK if one is installed, otherwise the official SDK image via Docker.
# Extra arguments are passed to `dotnet test`, e.g. ./run-tests.sh --filter WeaponTests
set -euo pipefail

cd "$(dirname "$0")"
PROJECT="DotNetHarness/Tests/WeaponSystem.Tests.csproj"

if command -v dotnet >/dev/null 2>&1; then
  exec dotnet test "$PROJECT" "$@"
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "Neither the .NET SDK nor Docker is installed. Install one of them to run the tests." >&2
  exit 1
fi

exec docker run --rm \
  -v "$PWD":/work -w /work \
  -e DOTNET_CLI_TELEMETRY_OPTOUT=1 -e DOTNET_NOLOGO=1 \
  mcr.microsoft.com/dotnet/sdk:10.0 \
  dotnet test "$PROJECT" "$@"
