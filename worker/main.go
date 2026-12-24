//go:build wasip1

// The worker. Each action is a function the screen runs by name (the
// manifest's actions); host.go is the SDK's helper. The rules are in rules.go,
// what a run leaves behind in records.go, and what isn't about this game in
// shared_*.go.
//
// The screen says what a person reads: a refusal here is for whoever works on it.
package main

import (
	"strings"
)

type standing struct {
	Records records `json:"records"`
}

func stands(at visit, screen string) (any, error) {
	now, err := readRecords(at, screen)
	return standing{now}, err
}

func latestScreen(person string) (string, error) {
	found, err := rows(`SELECT screen FROM players WHERE person = ?`, person)
	screen := ""
	if len(found) == 1 {
		read(found[0], &screen)
	}
	return screen, err
}

// open makes this the person's screen that goes on, and gives it what it starts from.
//
//go:wasmexport open
func open() int32 {
	return act(&struct{}{}, func(at visit) (any, error) {
		screen := randomName()
		run, sea, err := runsGoing(at.person)
		if err != nil {
			return nil, err
		}
		steps := []sqlStep{sqlExec(`INSERT INTO players (person, screen) VALUES (?, ?)
			ON CONFLICT (person) DO UPDATE SET screen = excluded.screen`, at.person, screen)}
		if sea != nil && sea.Day < dayOf(at.now, -1) {
			closing, err := closeRun(at, sea)
			if err != nil {
				return nil, err
			}
			steps, sea = append(steps, closing...), nil
		}
		given, more := newTickets(at.person, ticketsInHand)
		steps = append(append(steps, daySeeds(at.now)...), more...)
		if _, err := sqlBatch(steps...); err != nil {
			return nil, err
		}
		now, err := readRecords(at, screen)
		return struct {
			Screen  string   `json:"screen"`
			Tickets []ticket `json:"tickets"`
			Run     *going   `json:"run"`
			Sea     *going   `json:"sea"`
			Records records  `json:"records"`
		}{screen, given, run, sea, now}, err
	})
}

// look reads the records again. It is in the manifest's reads.
//
//go:wasmexport look
func look() int32 {
	asked := struct{ Screen string }{}
	return act(&asked, func(at visit) (any, error) { return stands(at, asked.Screen) })
}

type played struct {
	Screen string
	Ticket string
	Lesson int
	Moves  any // a string, or else no run at all
}

func (asked *played) moves() string {
	moves, can := asked.Moves.(string)
	if !can {
		return "?"
	}
	return moves
}

// save keeps a run in the middle, from the screen that goes on.
//
//go:wasmexport save
func save() int32 {
	asked := played{}
	return act(&asked, func(at visit) (any, error) {
		stopped := func(why string) (any, error) { return map[string]string{"stopped": why}, nil }
		latest, err := latestScreen(at.person)
		if err != nil {
			return nil, err
		}
		if latest == "" || latest != asked.Screen {
			return stopped("elsewhere")
		}
		ordinary, sea, err := runsGoing(at.person)
		if err != nil {
			return nil, err
		}
		it, err := find(at.person, asked.Ticket, ordinary, sea)
		if err != nil {
			return nil, err
		}
		if it == nil {
			return nil, refused("There is no such ticket.")
		}
		if it.final || it.result != nil && it.result.ended == 1 {
			return stopped("over")
		}
		moves := asked.moves()
		if it.day != "" && (it.going == nil || !strings.HasPrefix(moves, it.going.Moves)) {
			return stopped("split")
		}
		run, can := replay(it.Seed, moves, asked.Lesson)
		if !can || !it.takes(asked.Lesson) {
			return nil, refused("No run goes like this.")
		}
		steps := []sqlStep{sqlExec(`UPDATE players SET screen = screen WHERE person = ? AND screen = ?`, at.person, asked.Screen).changing(1)}
		if it.day != "" {
			steps = append(steps, sqlExec(`UPDATE going SET moves = ?, score = ?, largest = ? WHERE person = ? AND ticket = ? AND moves = ?`,
				moves, run.score, run.largest, at.person, asked.Ticket, it.going.Moves).changing(1))
		} else {
			if ordinary != nil && it.going == nil {
				closing, err := closeRun(at, ordinary)
				if err != nil {
					return nil, err
				}
				steps = append(steps, closing...)
			}
			steps = append(steps, sqlExec(`INSERT INTO going (person, sea, ticket, seed, lesson, moves, day, score, largest) VALUES (?, 0, ?, ?, ?, ?, '', ?, ?)
				ON CONFLICT (person, sea) DO UPDATE SET ticket = excluded.ticket, seed = excluded.seed, lesson = excluded.lesson,
					moves = excluded.moves, score = excluded.score, largest = excluded.largest`,
				at.person, asked.Ticket, it.Seed, asked.Lesson, moves, run.score, run.largest))
		}
		_, err = sqlBatch(steps...)
		return map[string]bool{"ok": true}, err
	})
}

type outcome struct {
	Score    int  `json:"score"`
	Largest  int  `json:"largest"`
	Sent     int  `json:"sent"`
	Boats    int  `json:"boats"`
	BestBoat int  `json:"bestBoat"`
	NewBest  bool `json:"newBest"`
	Before   int  `json:"before"`
	Place    int  `json:"place"`
	Learned  bool `json:"learned"`
}

type finished struct {
	Kept    bool     `json:"kept"`
	Records records  `json:"records"`
	Tickets []ticket `json:"tickets"`
	Result  *outcome `json:"result"`
}

// finish plays a run again and keeps the score that comes out, from any of the
// person's screens. It takes no score: moves no run can have, or a ticket not
// the person's, keep nothing.
//
//go:wasmexport finish
func finish() int32 {
	asked := played{}
	return act(&asked, func(at visit) (any, error) {
		answer := finished{Tickets: []ticket{}}
		no := func() (any, error) {
			now, err := readRecords(at, asked.Screen)
			answer.Records = now
			return answer, err
		}
		ordinary, sea, err := runsGoing(at.person)
		if err != nil {
			return nil, err
		}
		it, err := find(at.person, asked.Ticket, ordinary, sea)
		if err != nil {
			return nil, err
		}
		if it == nil {
			return no()
		}
		found, err := rows(`SELECT best FROM players WHERE person = ?`, at.person)
		if err != nil {
			return nil, err
		}
		came := outcome{}
		if len(found) == 1 {
			read(found[0], &came.Before)
		}
		steps := []sqlStep{}
		if it.final {
			// A sea counts once: what is kept of it is the answer.
			if was := it.result; was != nil {
				came.Score, came.Largest, came.Sent, came.Boats, came.BestBoat = was.score, was.largest, was.sent, was.boats, was.bestBoat
			}
		} else {
			moves := asked.moves()
			run, can := replay(it.Seed, moves, asked.Lesson)
			if !can || !it.takes(asked.Lesson) || it.day != "" && (it.going == nil || !strings.HasPrefix(moves, it.going.Moves)) {
				return no()
			}
			came.Score, came.Largest, came.Sent, came.Boats, came.BestBoat = run.score, run.largest, run.sent, run.boats, run.bestBoat
			came.NewBest = run.lesson == 0 && run.score > came.Before
			came.Learned = run.lesson > 0 && run.learned()
			steps = it.keep(at.now, run, moves)
		}
		given, more := newTickets(at.person, 1)
		if _, err := sqlBatch(append(steps, more...)...); err != nil {
			return nil, err
		}
		now, err := readRecords(at, asked.Screen)
		if err != nil {
			return nil, err
		}
		mine := now.Mine
		switch {
		case it.day != "":
			on, err := readRanking(ofDay, it.day, at.person)
			if err != nil {
				return nil, err
			}
			mine = on.mine
		case asked.Lesson > 0:
			mine = nil
		}
		if mine != nil {
			came.Place = mine.Place
		}
		return finished{true, now, given, &came}, nil
	})
}

// takeSea takes today's sea, once a day a person, or answers the one going.
//
//go:wasmexport sea
func takeSea() int32 {
	asked := struct{ Screen string }{}
	return act(&asked, func(at visit) (any, error) {
		answer := func(sea *going) (any, error) {
			now, err := readRecords(at, asked.Screen)
			return struct {
				Sea     *going  `json:"sea"`
				Records records `json:"records"`
			}{sea, now}, err
		}
		day := dayOf(at.now, 0)
		_, sea, err := runsGoing(at.person)
		if err != nil {
			return nil, err
		}
		if sea != nil && sea.Day == day {
			return answer(sea)
		}
		latest, err := latestScreen(at.person)
		if err != nil {
			return nil, err
		}
		taken, err := rows(`SELECT 1 FROM seas WHERE day = ? AND person = ?`, day, at.person)
		if err != nil {
			return nil, err
		}
		if len(taken) > 0 || latest == "" || latest != asked.Screen {
			return answer(nil)
		}
		steps := []sqlStep{}
		if sea != nil {
			if steps, err = closeRun(at, sea); err != nil {
				return nil, err
			}
		}
		name := randomName()
		steps = append(append(steps, daySeeds(at.now)...),
			sqlExec(`INSERT INTO seas (day, person, ticket) VALUES (?, ?, ?)`, day, at.person, name),
			sqlExec(`INSERT INTO going (person, sea, ticket, seed, lesson, moves, day, score, largest)
				SELECT ?, 1, ?, seed, 0, '', day, 0, 1 FROM days WHERE day = ?`, at.person, name, day).changing(1))
		if _, err := sqlBatch(steps...); err != nil {
			return nil, err
		}
		if _, sea, err = runsGoing(at.person); err != nil {
			return nil, err
		}
		return answer(sea)
	})
}

func isWord(word string) bool {
	for _, each := range word {
		if each < 'a' || each > 'z' {
			return false
		}
	}
	return len(word) >= 1 && len(word) <= 24
}

// set changes what the person set, as far as it is named.
//
//go:wasmexport set
func set() int32 {
	asked := struct {
		Screen   string
		Sound    *bool
		Night    *string
		Nameless *bool
		Lesson   *int
		Seen     *string
	}{}
	return act(&asked, func(at visit) (any, error) {
		steps := []sqlStep{sqlExec(`INSERT INTO players (person) VALUES (?) ON CONFLICT (person) DO NOTHING`, at.person)}
		put := func(column string, value any) {
			steps = append(steps, sqlExec(`UPDATE players SET `+column+` = ? WHERE person = ?`, value, at.person))
		}
		if asked.Sound != nil {
			put("sound", whole(*asked.Sound))
		}
		if asked.Nameless != nil {
			put("nameless", whole(*asked.Nameless))
		}
		if night := asked.Night; night != nil {
			if *night != "" && *night != "light" && *night != "dark" {
				return nil, refused("The night is light, dark or left to the screen.")
			}
			put("night", *night)
		}
		if lesson := asked.Lesson; lesson != nil {
			if *lesson != 0 && *lesson != 1 {
				return nil, refused("Lessons can be skipped, with 0, or begun again, with 1.")
			}
			put("lesson", *lesson)
		}
		if word := asked.Seen; word != nil {
			if !isWord(*word) {
				return nil, refused("What was seen is a word of 1 to 24 letters from a to z.")
			}
			steps = append(steps, sqlExec(`INSERT INTO seen (person, word) SELECT ?, ?
				WHERE (SELECT count(*) FROM seen WHERE person = ?) < ? ON CONFLICT (person, word) DO NOTHING`, at.person, *word, at.person, wordsKept))
		}
		if _, err := sqlBatch(steps...); err != nil {
			return nil, err
		}
		return stands(at, asked.Screen)
	})
}

// clearRecords deletes the person's own results. Runs in the middle stay, as
// does what they set, and today's sea stays taken.
//
//go:wasmexport clear
func clearRecords() int32 {
	asked := struct{ Screen string }{}
	return act(&asked, func(at visit) (any, error) {
		day := dayOf(at.now, 0)
		if _, err := sqlBatch(
			sqlExec(`DELETE FROM results WHERE person = ?`, at.person),
			sqlExec(`DELETE FROM weeks WHERE person = ?`, at.person),
			sqlExec(`DELETE FROM seas WHERE person = ? AND done = 1 AND day <> ?`, at.person, day),
			sqlExec(`UPDATE seas SET score = 0, largest = 0 WHERE person = ? AND day = ?`, at.person, day),
			sqlExec(`UPDATE players SET best = 0, runs = 0, largest = 0, sent = 0, best_boat = 0 WHERE person = ?`, at.person),
		); err != nil {
			return nil, err
		}
		return stands(at, asked.Screen)
	})
}

func main() {}
