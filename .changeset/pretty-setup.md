---
"@altpress/altpress": patch
---

The setup command now shows each step with a spinner and a check mark (or a cross if it failed), in colour, and ends with a clear last screen. Creating the database, the KV namespace and the file bucket are separate steps. Output that goes to a file or to CI stays plain text. No update step is needed.
