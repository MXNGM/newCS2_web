# Misje newCS2

Każda misja = osobny plik `.json` w tym folderze (pliki zaczynające się od `_` są ignorowane). Admin może też dodawać misje
w panelu (ADMIN → Misje) - one trafiają do bazy (serwer Vercela nie może zapisywać plików w repo), a pliki stąd są misjami "wbudowanymi".

Pola:
| pole | znaczenie |
|---|---|
| `key` | unikalny identyfikator (`a-z 0-9 _`, 2-40 znaków) |
| `title`, `desc` | nazwa i opis |
| `reward` | nagroda w monetach |
| `event` | `gc_login` (logowanie serwera GC), `match` (zakończony mecz), `manual` (tylko ręcznie) |
| `filter` | (dla `match`) `{ "source": "any/bots/matchmaking", "mode": "any/premier/competitive/wingman/casual/deathmatch/other", "result": "any/win/loss/draw", "map": "any/de_dust2/..." }` |
| `stat` | co liczymy do `target`: `count` (każdy mecz = 1), `wins`, `kills`, `assists`, `mvps`, `score` |
| `target` | ile trzeba uzbierać (domyślnie 1) |
| `starts_at`, `ends_at` | ISO (np. `2026-12-24T00:00:00Z`) albo `null` - misja dostępna tylko w tym oknie |
| `repeat` | `none` (raz), `hourly`, `daily`, `weekly`, `monthly` (okres liczony wg czasu polskiego) albo `every:N` (co N godzin, N 1..720) - postęp zeruje się na początku okresu |
| `enabled` | `false` wyłącza misję |
