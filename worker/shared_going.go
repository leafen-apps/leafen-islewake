//go:build wasip1

package main

// Shared by games, with nothing of this one in it: tickets, the runs in the
// middle of being played, and which screen goes on with them.
//
// A run is played on a ticket, which carries the seed the worker chose for it.
// A screen has a few in hand, so that the next run starts at once and one can
// be played while the connection is gone.

import (
	"encoding/json"
	"errors"
	"math/rand/v2"
	"strconv"
	"time"
)

const (
	ticketsInHand = 5  // what a screen is given as it opens
	ticketsKept   = 50 // of one person's, on all their screens; the oldest go first
	daysAhead     = 7  // whose seeds are made already, for an action that only reads
	daysKept      = 15
)

// visit is who runs an action, and when.
type visit struct {
	person string
	now    time.Time
}

type ticket struct {
	Ticket string `json:"ticket"`
	Seed   uint32 `json:"seed"`
}

// going is a run in the middle. Day is the day of a day's own run, and "" for others.
type going struct {
	ticket
	Lesson  int    `json:"lesson"`
	Moves   string `json:"moves"`
	Day     string `json:"day"`
	score   int
	largest int
}

// refused is a no with a sentence of its own.
type refused string

func (no refused) Error() string { return string(no) }

// act runs an action for a person with an account, and answers what it does.
// Two runs may cross, such as those of two screens: the one whose batch found
// other than it had read keeps nothing, and is done again.
func act(input any, does func(at visit) (any, error)) int32 {
	from := readTold()
	if from.Person == nil {
		return fail("Runs are kept for people with an account.")
	}
	if len(from.Input) > 0 && json.Unmarshal(from.Input, input) != nil {
		return fail("The input isn't as this action takes it.")
	}
	now, err := time.Parse(time.RFC3339, from.Now)
	if err != nil {
		now = time.Now()
	}
	for try := 1; ; try++ {
		answer, err := does(visit{from.Person.ID, now})
		if err == nil {
			return output(answer)
		}
		var no refused
		if errors.As(err, &no) {
			return fail(string(no))
		}
		var host *hostRefusal
		if try < 3 && errors.As(err, &host) && (host.Reason == "changes" || host.Reason == "unique") {
			continue
		}
		println(err.Error())
		return fail("What is kept couldn't be reached.")
	}
}

// read puts a row's values where they go.
func read(row []json.RawMessage, to ...any) {
	for index, each := range to {
		_ = json.Unmarshal(row[index], each)
	}
}

// whole is a yes or no as the app's data has it, which knows whole numbers only.
func whole(yes bool) int {
	if yes {
		return 1
	}
	return 0
}

// randomName is unlike any other. Its numbers are ChaCha8's, begun anew in each
// run from the system's own chance; crypto/rand would make the worker a
// third of a megabyte larger, and a name here opens nothing to anyone but its person.
func randomName() string {
	return strconv.FormatUint(rand.Uint64(), 36) + "-" + strconv.FormatUint(rand.Uint64(), 36)
}

func newTickets(person string, count int) ([]ticket, []sqlStep) {
	given, steps := []ticket{}, []sqlStep{}
	for range count {
		each := ticket{Ticket: randomName(), Seed: rand.Uint32()}
		given = append(given, each)
		steps = append(steps, sqlExec(`INSERT INTO tickets (ticket, person, seed) VALUES (?, ?, ?)`, each.Ticket, person, each.Seed))
	}
	return given, append(steps, sqlExec(`DELETE FROM tickets WHERE person = ? AND id NOT IN
		(SELECT id FROM tickets WHERE person = ? ORDER BY id DESC LIMIT ?)`, person, person, ticketsKept))
}

// runsGoing reads the person's ordinary run in the middle and their day's one, nil for none.
func runsGoing(person string) (ordinary, sea *going, err error) {
	found, err := rows(`SELECT ticket, seed, lesson, moves, day, score, largest FROM going WHERE person = ?`, person)
	for _, row := range found {
		each := &going{}
		read(row, &each.Ticket, &each.Seed, &each.Lesson, &each.Moves, &each.Day, &each.score, &each.largest)
		if each.Day == "" {
			ordinary = each
		} else {
			sea = each
		}
	}
	return ordinary, sea, err
}

// daySeeds makes the seeds of today and the days after it that have none yet,
// and forgets what is long past. An unfinished day's run waits for its person.
func daySeeds(now time.Time) []sqlStep {
	steps := []sqlStep{}
	for after := range daysAhead + 1 {
		steps = append(steps, sqlExec(`INSERT INTO days (day, seed) VALUES (?, ?) ON CONFLICT (day) DO NOTHING`, dayOf(now, after), rand.Uint32()))
	}
	past := dayOf(now, -daysKept)
	return append(steps,
		sqlExec(`DELETE FROM days WHERE day < ?`, past),
		sqlExec(`DELETE FROM seas WHERE day < ? AND done = 1`, past))
}
