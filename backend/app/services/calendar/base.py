"""What every calendar provider must offer. Sync, the API and the UI only talk to this interface,
so Google, Outlook or plain iCal links can be added later without touching them."""
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from app.services.calendar.ical import ParsedEvent


class CalendarConnectionError(Exception):
    """The service could not be reached or refused the credentials."""


@dataclass
class RemoteCalendar:
    url: str
    name: str


@dataclass
class RemoteEvent:
    href: str  # where the event lives on the server; needed to edit or delete it
    event: ParsedEvent


class CalendarProvider(Protocol):
    def list_calendars(self) -> list[RemoteCalendar]: ...

    def fetch_events(self, calendar_url: str, start: datetime, end: datetime) -> list[RemoteEvent]:
        """All event occurrences overlapping [start, end), with recurring events expanded."""
        ...

    def create_event(self, calendar_url: str, ics: str) -> str:
        """Store a new event; returns its href."""
        ...

    def update_event(self, calendar_url: str, href: str, ics: str) -> None: ...

    def delete_event(self, calendar_url: str, href: str) -> None: ...
