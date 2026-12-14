"""CalDAV: Apple iCloud (and any other CalDAV server, e.g. Nextcloud or Radicale in tests).

iCloud needs an *app-specific password* (appleid.apple.com → Sign-In and Security),
not the normal Apple ID password.
"""
from datetime import datetime
from zoneinfo import ZoneInfo

import caldav
from caldav.lib import error as caldav_error

from app.services.calendar.base import CalendarConnectionError, RemoteCalendar, RemoteEvent
from app.services.calendar.ical import parse_component

ICLOUD_URL = "https://caldav.icloud.com/"


class CalDAVProvider:
    def __init__(self, server_url: str, username: str, password: str, tz: ZoneInfo):
        self._tz = tz
        self._client = caldav.DAVClient(
            url=server_url,
            username=username,
            password=password,
            timeout=30,
            require_tls=server_url.startswith("https://"),
        )

    def _calendar(self, url: str) -> caldav.Calendar:
        return self._client.calendar(url=url)

    def list_calendars(self) -> list[RemoteCalendar]:
        try:
            calendars = self._client.principal().calendars()
        except (caldav_error.AuthorizationError, caldav_error.NotFoundError, caldav_error.DAVError) as exc:
            raise CalendarConnectionError(str(exc)) from exc
        except Exception as exc:  # network errors come from the HTTP library underneath
            raise CalendarConnectionError(str(exc)) from exc
        result = []
        for calendar in calendars:
            # Skip task lists (Reminders): only calendars that hold events.
            components = calendar.get_supported_components() if hasattr(calendar, "get_supported_components") else ["VEVENT"]
            if "VEVENT" in components:
                result.append(RemoteCalendar(url=str(calendar.url), name=calendar.get_display_name() or "Calendar"))
        return result

    def fetch_events(self, calendar_url: str, start: datetime, end: datetime) -> list[RemoteEvent]:
        try:
            objects = self._calendar(calendar_url).search(start=start, end=end, event=True, expand=True)
        except Exception as exc:
            raise CalendarConnectionError(str(exc)) from exc
        events = []
        for obj in objects:
            for component in obj.icalendar_instance.walk("VEVENT"):
                events.append(RemoteEvent(href=str(obj.url), event=parse_component(component, self._tz)))
        return events

    def create_event(self, calendar_url: str, ics: str) -> str:
        try:
            return str(self._calendar(calendar_url).save_event(ics).url)
        except Exception as exc:
            raise CalendarConnectionError(str(exc)) from exc

    def update_event(self, calendar_url: str, href: str, ics: str) -> None:
        try:
            obj = self._calendar(calendar_url).event_by_url(href)
            obj.load()  # fetches the current ETag, so we never overwrite a newer edit from a phone
            obj.data = ics
            obj.save()
        except Exception as exc:
            raise CalendarConnectionError(str(exc)) from exc

    def delete_event(self, calendar_url: str, href: str) -> None:
        try:
            self._calendar(calendar_url).event_by_url(href).delete()
        except Exception as exc:
            raise CalendarConnectionError(str(exc)) from exc
