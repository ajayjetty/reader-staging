#!/bin/sh
# THE REAL-NAME SWEEP, for the owner to run with a word list only the owner holds.
#   sh scripts/name-sweep.sh /path/outside/the/repo/names.txt
# The list is one name or word per line. It is read, never copied, and must stay outside this folder.
# Every tracked file, every commit message and every blob in history is searched; a match prints where, never the list.
[ -f "$1" ] || { echo "Give the path of your word list (one name per line), kept outside this repo."; exit 2; }
cd "$(dirname "$0")/.." || exit 1
case "$(cd "$(dirname "$1")" && pwd)/" in "$(pwd)/"*) echo "Keep the word list outside this repo."; exit 2;; esac
hits=0
git grep -n -I -i -F -f "$1" -- . && hits=1
while IFS= read -r name; do
  [ -z "$name" ] && continue
  if git log --all -i -F --grep="$name" --format='commit message of %h' | grep -q .; then echo "a commit message matches a listed name"; hits=1; fi
  if git log --all -i -S"$name" --format='history of %h' | grep -q .; then echo "the history holds a listed name (commit: $(git log --all -i -S"$name" --format=%h | head -1))"; hits=1; fi
done < "$1"
[ $hits -eq 0 ] && echo "ok: none of the listed names is in the files, the commit messages or the history"
exit $hits
