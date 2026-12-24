package main

// Shared by games, with nothing of this one in it: days and weeks, in UTC.

import "time"

// dayOf names a day: "2026-12-23". It takes days before or after with it.
func dayOf(now time.Time, after int) string {
	return now.UTC().AddDate(0, 0, after).Format(time.DateOnly)
}

// weekOf names a week by its Monday: "2026-12-21".
func weekOf(now time.Time) string {
	return dayOf(now, -(int(now.UTC().Weekday())+6)%7)
}

// tillTomorrow is how many seconds the day still has.
func tillTomorrow(now time.Time) int {
	now = now.UTC()
	return 24*60*60 - now.Hour()*60*60 - now.Minute()*60 - now.Second()
}
