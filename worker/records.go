//go:build wasip1

package main

// What a run leaves behind: one result a ticket, which a higher score of the
// same ticket replaces, and the person's records that follow from it.

import (
	"slices"
	"strings"
	"time"
)

const (
	resultsKept = 50
	resultsTold = 10
	wordsKept   = 40
)

type result struct {
	Score   int `json:"score"`
	Largest int `json:"largest"`
	Lesson  int `json:"lesson"`
}

type today struct {
	Day      string   `json:"day"`
	Weathers []int    `json:"weathers"`
	State    string   `json:"state"`
	Score    int      `json:"score"`
	Largest  int      `json:"largest"`
	Left     int      `json:"left"`
	Of       int      `json:"of"`
	Ranking  []placed `json:"ranking"`
	Mine     *placed  `json:"mine"`
}

type yesterday struct {
	First *placed `json:"first"`
	Mine  *placed `json:"mine"`
	Going bool    `json:"going"`
}

type records struct {
	Best      int       `json:"best"`
	Runs      int       `json:"runs"`
	Last      []result  `json:"last"` // the newest first
	Median    int       `json:"median"`
	Nameless  bool      `json:"nameless"`
	Largest   int       `json:"largest"`
	Sent      int       `json:"sent"`
	BestBoat  int       `json:"bestBoat"`
	Lesson    int       `json:"lesson"`
	Seen      []string  `json:"seen"`
	Sound     bool      `json:"sound"`
	Night     string    `json:"night"`
	Week      []placed  `json:"week"`
	Mine      *placed   `json:"mine"`
	LastWeek  int       `json:"lastWeek"`
	Today     today     `json:"today"`
	Yesterday yesterday `json:"yesterday"`
	Isles     [7]int    `json:"isles"`
	Elsewhere bool      `json:"elsewhere"` // another screen of theirs was opened later
}

// median is the middle one of the newest results that weren't lessons.
func median(all []result) int {
	scores := []int{}
	for _, each := range all {
		if each.Lesson == 0 && len(scores) < resultsTold {
			scores = append(scores, each.Score)
		}
	}
	if len(scores) == 0 {
		return 0
	}
	slices.Sort(scores)
	return (scores[(len(scores)-1)/2] + scores[len(scores)/2]) / 2
}

// readRecords reads all a screen shows. A reader without a screen, such as a
// person's agent, isn't told of another.
func readRecords(at visit, screen string) (records, error) {
	now := records{Last: []result{}, Seen: []string{}, Lesson: 1}
	day, before := dayOf(at.now, 0), dayOf(at.now, -1)
	now.Today = today{Day: day, Weathers: []int{}, State: "open", Left: tillTomorrow(at.now)}

	found, err := rows(`SELECT best, runs, nameless, largest, sent, best_boat, lesson, sound, night, screen FROM players WHERE person = ?`, at.person)
	if err != nil {
		return now, err
	}
	if len(found) == 1 {
		nameless, sound, latest := 0, 0, ""
		read(found[0], &now.Best, &now.Runs, &nameless, &now.Largest, &now.Sent, &now.BestBoat, &now.Lesson, &sound, &now.Night, &latest)
		now.Nameless, now.Sound, now.Elsewhere = nameless == 1, sound == 1, screen != "" && latest != screen
	}
	if found, err = rows(`SELECT word FROM seen WHERE person = ? ORDER BY id`, at.person); err != nil {
		return now, err
	}
	for _, row := range found {
		word := ""
		read(row, &word)
		now.Seen = append(now.Seen, word)
	}
	if found, err = rows(`SELECT score, largest, lesson FROM results WHERE person = ? ORDER BY id DESC`, at.person); err != nil {
		return now, err
	}
	for _, row := range found {
		each := result{}
		read(row, &each.Score, &each.Largest, &each.Lesson)
		now.Last = append(now.Last, each)
	}
	now.Median = median(now.Last)
	now.Last = now.Last[:min(len(now.Last), resultsTold)]

	if found, err = rows(`SELECT score FROM weeks WHERE week = ? AND person = ?`, weekOf(at.now.AddDate(0, 0, -7)), at.person); err != nil {
		return now, err
	}
	if len(found) == 1 {
		read(found[0], &now.LastWeek)
	}

	if found, err = rows(`SELECT seed FROM days WHERE day = ?`, day); err != nil {
		return now, err
	}
	if len(found) == 1 {
		seed := uint32(0)
		read(found[0], &seed)
		now.Today.Weathers = forecast(seed, 4)
	}
	monday := weekOf(at.now)
	if found, err = rows(`SELECT day, score, largest FROM seas WHERE person = ? AND done = 1 AND day >= ?`, at.person, monday); err != nil {
		return now, err
	}
	for _, row := range found {
		name, score, largest := "", 0, 0
		read(row, &name, &score, &largest)
		if name == day {
			now.Today.State, now.Today.Score, now.Today.Largest = "done", score, largest
		}
		for index := range now.Isles {
			if dayOf(at.now, index-(int(at.now.UTC().Weekday())+6)%7) == name {
				now.Isles[index] = largest
			}
		}
	}
	_, sea, err := runsGoing(at.person)
	if err != nil {
		return now, err
	}
	if sea != nil && sea.Day == day {
		now.Today.State, now.Today.Score, now.Today.Largest = "going", sea.score, sea.largest
	}
	now.Yesterday.Going = sea != nil && sea.Day == before

	week, err := readRanking(ofWeek, monday, at.person)
	if err != nil {
		return now, err
	}
	here, err := readRanking(ofDay, day, at.person)
	if err != nil {
		return now, err
	}
	gone, err := readRanking(ofDay, before, at.person)
	if err != nil {
		return now, err
	}
	gone.first = gone.first[:min(len(gone.first), 1)]
	if err = nameThem(&week, &here, &gone); err != nil {
		return now, err
	}
	now.Week, now.Mine = week.first, week.mine
	now.Today.Ranking, now.Today.Mine, now.Today.Of = here.first, here.mine, here.of
	now.Yesterday.Mine = gone.mine
	if len(gone.first) == 1 {
		now.Yesterday.First = &gone.first[0]
	}
	return now, nil
}

// kept is what there is of a ticket: the run in the middle, its result, or
// only its seed.
type kept struct {
	person string
	ticket
	day    string // a sea's
	final  bool   // a sea that is done: nothing changes it
	going  *going
	result *resultRow
}

type resultRow struct {
	seed                                  uint32
	lesson, ended                         int
	score, largest, sent, boats, bestBoat int
}

// find looks a ticket of the person's up; nil where there is none.
func find(person, name string, runs ...*going) (*kept, error) {
	at := &kept{person: person, ticket: ticket{Ticket: name}}
	known := false
	for _, each := range runs {
		if each != nil && each.Ticket == name {
			at.going, at.Seed, at.day, known = each, each.Seed, each.Day, true
		}
	}
	found, err := rows(`SELECT seed, lesson, day, ended, score, largest, sent, boats, best_boat FROM results WHERE ticket = ? AND person = ?`, name, person)
	if err != nil {
		return nil, err
	}
	if len(found) == 1 {
		was := &resultRow{}
		read(found[0], &was.seed, &was.lesson, &at.day, &was.ended, &was.score, &was.largest, &was.sent, &was.boats, &was.bestBoat)
		at.result, at.Seed, at.final, known = was, was.seed, at.day != "", true
	}
	if found, err = rows(`SELECT day, done FROM seas WHERE ticket = ? AND person = ?`, name, person); err != nil {
		return nil, err
	}
	if len(found) == 1 {
		done := 0
		read(found[0], &at.day, &done)
		at.final, known = done == 1, true
	}
	if known {
		return at, nil
	}
	if found, err = rows(`SELECT seed FROM tickets WHERE ticket = ? AND person = ?`, name, person); err != nil || len(found) == 0 {
		return nil, err
	}
	read(found[0], &at.Seed)
	return at, nil
}

// takes says whether a run in this lesson may be one of this ticket.
func (at *kept) takes(lesson int) bool {
	return lesson >= 0 && lesson <= lessons && (at.day == "" || lesson == 0) &&
		(at.going == nil || at.going.Lesson == lesson) && (at.result == nil || at.result.lesson == lesson)
}

// keep is what keeps a run as its ticket's result. The run in the middle goes
// where these moves go on from it; where they part from it, it stays.
func (at *kept) keep(now time.Time, run *run, moves string) []sqlStep {
	steps := []sqlStep{}
	person, over := at.person, run.ended
	if at.going != nil {
		if strings.HasPrefix(moves, at.going.Moves) {
			steps = append(steps, sqlExec(`DELETE FROM going WHERE person = ? AND ticket = ? AND moves = ?`, person, at.Ticket, at.going.Moves).changing(1))
		} else {
			over = false
		}
	}
	if at.day != "" {
		steps = append(steps, sqlExec(`UPDATE seas SET done = 1, score = ?, largest = ? WHERE ticket = ? AND person = ? AND done = 0`,
			run.score, run.largest, at.Ticket, person).changing(1))
	}
	if run.lesson > 0 && run.learned() {
		steps = append(steps, sqlExec(`UPDATE players SET lesson = ? WHERE person = ? AND lesson = ?`, (run.lesson+1)%(lessons+1), person, run.lesson))
	}
	if run.made == 0 {
		return steps
	}
	was, more := at.result, 1
	if was != nil {
		if run.score <= was.score {
			if over && was.ended == 0 {
				steps = append(steps, sqlExec(`UPDATE results SET ended = 1 WHERE ticket = ?`, at.Ticket))
			}
			return steps
		}
		steps = append(steps, sqlExec(`DELETE FROM results WHERE ticket = ? AND person = ? AND score = ?`, at.Ticket, person, was.score).changing(1))
		over = over || was.ended == 1
		more = 0
	} else {
		was = &resultRow{}
	}
	best := 0
	if run.lesson == 0 {
		best = run.score
	}
	steps = append(steps,
		sqlExec(`DELETE FROM tickets WHERE ticket = ? AND person = ?`, at.Ticket, person),
		sqlExec(`INSERT INTO results (ticket, person, seed, lesson, day, ended, score, largest, sent, boats, best_boat)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			at.Ticket, person, at.Seed, run.lesson, at.day, whole(over), run.score, run.largest, run.sent, run.boats, run.bestBoat),
		sqlExec(`DELETE FROM results WHERE person = ? AND id NOT IN
			(SELECT id FROM results WHERE person = ? ORDER BY id DESC LIMIT ?)`, person, person, resultsKept),
		sqlExec(`UPDATE players SET best = max(best, ?), runs = runs + ?, largest = max(largest, ?), sent = sent + ?, best_boat = max(best_boat, ?)
			WHERE person = ?`, best, more, run.largest, run.sent-was.sent, run.bestBoat, person).changing(1),
		sqlExec(`DELETE FROM weeks WHERE week < ?`, weekOf(now.AddDate(0, 0, -7))))
	if best > 0 {
		steps = append(steps, sqlExec(`INSERT INTO weeks (week, person, score) VALUES (?, ?, ?)
			ON CONFLICT (week, person) DO UPDATE SET score = max(score, excluded.score)`, weekOf(now), person, best))
	}
	return steps
}

// closeRun keeps a run in the middle as far as it came.
func closeRun(at visit, each *going) ([]sqlStep, error) {
	it, err := find(at.person, each.Ticket, each)
	if err != nil {
		return nil, err
	}
	run, can := replay(each.Seed, each.Moves, each.Lesson)
	if !can || it == nil || it.final {
		// Never so while the rules stay as they were when it was saved.
		return []sqlStep{
			sqlExec(`DELETE FROM going WHERE person = ? AND ticket = ?`, at.person, each.Ticket),
			sqlExec(`UPDATE seas SET done = 1 WHERE ticket = ?`, each.Ticket),
		}, nil
	}
	return it.keep(at.now, run, each.Moves), nil
}
