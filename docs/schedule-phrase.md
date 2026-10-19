# Schedule phrase syntax

Type a sentence on the schedule page, choose **Preview days**, then **Save**. Nothing is written until you save. If a day already has a shift, the preview says it will replace that day. The phrase is read on this device.

A phrase is one or more clauses. Separate clauses with a comma, a semicolon, a new line, `then`, `but`, `except`, or `and also`.

```
nights Mon Wed Fri, off this weekend
nights this weekend but sunday off, and also the following weekend
```

Each clause is a shift, optional role, and a date or dates. Word order is flexible. Ordinary words around them are ignored, such as "I think", "put me on", or "should be". A word that is not a shift, a role, a date, or one of those extras makes the preview skip that clause and quote the part it could not read.

`but` and `except` start a new clause, and that clause still needs its own shift. `and also` copies the earlier shift onto the new dates.

```
nights this weekend but sunday off
nights this weekend, and also the following weekend
```

`except sunday` by itself does not drop Sunday. Name the shift: `but sunday off`.

`and` starts another clause when the next words name a shift. A number of shifts starting on a date fills that many days in a row.

```
2 night shifts starting today and a day shift next monday
```

## Shifts

| Say | Result |
| --- | --- |
| `day`, `days`, `D` | Day, 7a–7p |
| `night`, `nights`, `noc`, `N` | Night, 7p–7a |
| `evening`, `swing`, `E` | Evening, 3p–11p |
| `off`, `day off`, `O`, `X` | Off |
| `on call`, `call` | On-call |
| `vacation`, `pto`, `vac`, `V` | Vacation |
| `sick`, `ill` | Sick |
| `education`, `class`, `edu`, `CE` | Education, 8a–4p |
| Your own shift name | That shift |

A clock range can stand in for the shift name. `7a-7p` is a day, `7p-7a` is a night, `3p-11p` is an evening, and `8a-4p` is education. You can also write `7am-7pm`, `07:00-19:00`, or `0700-1900`. If you name both a shift and a time, the time is what gets saved.

## Roles

Put the role in the same clause as the shift.

`charge`, `preceptor`, `management`, `overtime` or `ot`, `project`, `other`

```
charge days Tue and Thu
```

## Dates

Weekdays can be listed or given as a range: `Mon Wed Fri`, `Tue and Thu`, `Mon through Wed`, `Mon-Wed`. `today` and `tomorrow` work. So do `this weekend`, `next weekend`, `this week`, and `next week`.

A count works too: `the next two weekends`, `the next three Mondays`, `the next two weeks`, `the next three weekdays`, `next 4 days`. `couple` means two. A count stops at twelve, and a week span stops at about two months. `next 4 days` is today and the three days after it.

```
7a-7p next week Mon through Wed
off this weekend
put me on night shift for the next two weekends
```

`the next two weekends` is the coming Saturday and Sunday, then the Saturday and Sunday after that. `the following weekend`, `the weekend after`, and `the one after` are the next Saturday and Sunday. `the next two weeks` is the next two calendar weeks, using the week-start setting on the schedule page. `the next three weekdays` is the next three Monday-to-Friday days, starting today if today is one.

Calendar dates: `March 10-14`, `March 10 through 14`, `March 10, 12, and 14`, `3/10-3/12`, `the 12th`. A bare range such as `10-14` uses the month on screen. A named month you are not currently viewing is the next time that month occurs.

`this week` and `next week` follow the week-start setting on the schedule page.

## Letter blocks

`D`, `N`, `E`, `O` or `X`, and `V` can run in a row. Spaces are optional.

```
D D N N off
DDNN off
```

The block starts on the day you tapped. If you have not tapped a day, it starts today, or on the 1st when you are looking at another month. You can name the start instead:

```
starting March 3 D D N N off
week of March 10: D N off
```

## Replacing a day

Naming a day that already has a shift replaces the whole day. If two clauses name the same day, the later one wins.

```
days Mon, nights Mon
```

That Monday is saved as a night. `off Monday` stores Off. It does not delete the day.

## Clearing a day

`clear`, `remove`, or `delete` removes the shift on those dates. The day is left empty.

```
clear Monday
clear this weekend
delete March 10-14
nights Mon, clear Tue
```

Words such as `change`, `swap`, and `move` are not read. The phrase does not look at shifts already on the calendar, so restate the shift and the date, or clear the day and enter it again.

These shapes are not read either: `every other weekend`, `until the 20th`, and `through the end of the month`. Use a count, a weekday list, or calendar dates instead.
