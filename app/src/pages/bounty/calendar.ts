const stamp = (seconds: number) => new Date(seconds * 1000).toISOString().replace(/[-:]|\.\d+/g, '')

/** An event at the end of the notice, with an alarm two hours before. */
export function calendarFile(id: number, leavesAt: number, url: string, now = Date.now() / 1000): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Peira//EN',
    'BEGIN:VEVENT',
    `UID:peira-bounty-${id}-${leavesAt}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(leavesAt)}`,
    `DTEND:${stamp(leavesAt + 900)}`,
    `SUMMARY:Peira: the sponsor of bounty ${id} can leave`,
    `DESCRIPTION:From now on the reward can be taken back. Until that happens an attack still counts.`,
    `URL:${url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:Peira bounty ${id}: two hours left`,
    'TRIGGER:-PT2H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}
