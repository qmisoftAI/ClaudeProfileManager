#!/bin/sh
# Runs in a terminal window on Linux and macOS and becomes Claude Code: only its login (mode 'login') or a session (mode 'session').
# Usage: start-claude.sh <pid file> <login folder> <working folder> <claude> <login|session>
# The login folder is set for this process only; nothing is saved to the system or to a shell profile.
[ "$#" -eq 5 ] || exit 2
pid_file=$1; login=$2; folder=$3; claude=$4; mode=$5
for path in "$pid_file" "$login" "$folder" "$claude"; do case $path in /*) ;; *) exit 2 ;; esac; done
case $mode in login) set -- auth login ;; session) set -- ;; *) exit 2 ;; esac
# A terminal can bring its own environment, for example from a shell profile. These would override the account's login.
for name in $(env | sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p'); do
  case $name in ANTHROPIC_*|CLAUDE*|AWS_BEARER_TOKEN_BEDROCK) unset "$name" ;; esac
done
CLAUDE_CONFIG_DIR=$login; export CLAUDE_CONFIG_DIR
cd "$folder" || exit 3
umask 077
# exec keeps the process id, so the number written here is the one of Claude Code itself.
printf '%s\n' "$$" > "$pid_file.new" && mv "$pid_file.new" "$pid_file" || exit 4
umask 022
exec "$claude" "$@"
