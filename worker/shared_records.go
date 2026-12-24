//go:build wasip1

package main

// Shared by games, with nothing of this one in it: rankings of a week and of a
// day, kept in data/1.sql's tables.

const ranked = 10

type placed struct {
	Place int    `json:"place"`
	Name  string `json:"name"` // "" for one who left it out, or whom the reader can't be told
	Score int    `json:"score"`
	Mine  bool   `json:"mine"`
}

type ranking struct {
	first []placed // up to ten
	mine  *placed
	of    int // how many have a place
}

// The tables a ranking is read from, with what picks the week or the day.
const (
	ofWeek = `weeks WHERE week = ?`
	ofDay  = `seas WHERE done = 1 AND day = ?`
)

// readRanking reads the first ones and the person's own place; those with the
// same score share a place. The names are IDs till nameThem has been told.
func readRanking(from, when, person string) (ranking, error) {
	now := ranking{first: []placed{}}
	found, err := rows(`SELECT place, r.person, score, coalesce(nameless, 0), line, of FROM (
			SELECT person, score, rank() OVER (ORDER BY score DESC) AS place,
				row_number() OVER (ORDER BY score DESC, person) AS line, count(*) OVER () AS of
			FROM `+from+` AND score > 0) r LEFT JOIN players p ON p.person = r.person
		WHERE line <= ? OR r.person = ? ORDER BY line`, when, ranked, person)
	for _, row := range found {
		each, nameless, line := placed{}, 0, 0
		read(row, &each.Place, &each.Name, &each.Score, &nameless, &line, &now.of)
		each.Mine = each.Name == person
		if nameless == 1 {
			each.Name = ""
		}
		if each.Mine {
			mine := each
			now.mine = &mine
		}
		if line <= ranked {
			now.first = append(now.first, each)
		}
	}
	return now, err
}

// nameThem puts people's names where their IDs are.
func nameThem(rankings ...*ranking) error {
	all, people, asked := []*placed{}, []string{}, map[string]bool{}
	for _, each := range rankings {
		for index := range each.first {
			all = append(all, &each.first[index])
		}
		if each.mine != nil {
			all = append(all, each.mine)
		}
	}
	for _, each := range all {
		if each.Name != "" && !asked[each.Name] {
			asked[each.Name] = true
			people = append(people, each.Name)
		}
	}
	if len(people) == 0 {
		return nil
	}
	names, err := peopleNames(people...)
	for _, each := range all {
		each.Name = names[each.Name]
	}
	return err
}
