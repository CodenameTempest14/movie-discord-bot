# src/commands

One file per slash command. Each exports `{ data, execute }`; `src/load-commands.js` loads every `.js` file here.
After adding or changing a command's name or options, run `npm run deploy`.

`movienight.js` has subcommands (`poll`, `endpoll`, `schedule`, `cancel`) and also exports `autocomplete` (suggestions for `movie:`, `when:` and `schedule:`; `src/index.js` calls it). The code that announces poll results lives in `src/movienight-poll.js` and the reminder sender in `src/movienight-reminder.js`.
