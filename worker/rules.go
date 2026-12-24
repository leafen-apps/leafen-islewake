package main

// The rules of a run, the same as ui/rules.js has them, which says what each
// is for. tests/runs.json holds both to each other.

import "slices"

const (
	wide, tall, places = 4, 5, 20
	top                = 14

	firstBoat, nextBoat = 6, 8
	gift, giftTop       = 5, 12

	swell, ebb, lane          = 1, 2, 4
	firstWeather, nextWeather = 20, 8
	double                    = 6
	rocks, laneBoat           = 2, 3
	washedTo                  = 3
	mostMoves                 = 20000

	lessons     = 3
	mergedFirst = 6
	laneFirst   = 32
	boatsFirst  = 3

	rock = -1
)

var (
	points = [...]int{0, 0, 2, 5, 10, 20, 45, 90, 180, 380, 800, 1700, 3500, 20000, 50000, 120000}
	kinds  = [...]int{swell, ebb, lane}
	beside [places][]int
	// The places of each row or column, from the side the tide runs to.
	lines [4][][]int
)

func init() {
	for at := range places {
		x, y := at%wide, at/wide
		if y > 0 {
			beside[at] = append(beside[at], at-wide)
		}
		if x < wide-1 {
			beside[at] = append(beside[at], at+1)
		}
		if y < tall-1 {
			beside[at] = append(beside[at], at+wide)
		}
		if x > 0 {
			beside[at] = append(beside[at], at-1)
		}
	}
	for x := range wide {
		up := []int{}
		for y := range tall {
			up = append(up, y*wide+x)
		}
		down := slices.Clone(up)
		slices.Reverse(down)
		lines[0], lines[2] = append(lines[0], up), append(lines[2], down)
	}
	for y := range tall {
		left := []int{}
		for x := range wide {
			left = append(left, y*wide+x)
		}
		right := slices.Clone(left)
		slices.Reverse(right)
		lines[1], lines[3] = append(lines[1], right), append(lines[3], left)
	}
}

type sea [places]int

type run struct {
	lesson                        int
	random, skies                 uint32
	cells                         sea
	made                          int // how many moves
	score, largest                int
	merged, washed, sent          int
	boats, bestBoat               int // what boats were worth, all of them and the best one
	came, nextBoat                int
	kind, weather, left, weathers int
	coming, comingIn              int
	ended                         bool
}

func isBoat(cell int) bool     { return cell < -15 }
func boat(room, waits int) int { return -(room*16 + waits) }

func lasts(weather, count int) int {
	switch {
	case weather == swell:
		return min(14+count*4, 60)
	case weather&swell != 0:
		return 16
	}
	return 8
}

func boatsAtOnce(sent, weather int) int {
	most := 1
	if sent >= 10 {
		most = 3
	} else if sent >= 4 {
		most = 2
	}
	if weather&lane != 0 {
		most++
	}
	return most
}

// learned says whether a run taught what its lesson is for.
func (now *run) learned() bool {
	passed := now.weathers
	if now.weather != 0 {
		passed--
	}
	switch now.lesson {
	case 1:
		return now.sent > 0
	case 2:
		return now.washed > 0 && passed > 0
	}
	return passed > 1
}

func chance(row *uint32, below int) int {
	*row += 0x6D2B79F5
	t := *row
	t = (t ^ t>>15) * (t | 1)
	t ^= t + (t^t>>7)*(t|61)
	return int((t ^ t>>14) % uint32(below))
}

func newRun(seed uint32, lesson int) *run {
	now := &run{lesson: lesson, random: seed, skies: ^seed, largest: 1, nextBoat: firstBoat, comingIn: firstWeather}
	switch lesson {
	case 1:
		now.nextBoat, now.comingIn = 1, 0
		now.cells[1], now.cells[9], now.cells[11] = 1, 1, 1
	case 2:
		now.comingIn = laneFirst
	}
	if lesson != 1 {
		for range 3 {
			now.newIsland()
		}
		now.tellWeather()
	}
	return now
}

func (now *run) tellWeather() {
	if now.lesson == 2 {
		now.coming = lane
		return
	}
	switch {
	case now.lesson == 3 && now.weathers < 2:
		now.kind = 1 - now.weathers
	case now.weathers > 0:
		now.kind = (now.kind + 1 + chance(&now.skies, 2)) % 3
	default:
		now.kind = chance(&now.skies, 3)
	}
	now.coming = kinds[now.kind]
	if now.weathers >= double {
		now.coming = 7 - now.coming
	}
}

func (now *run) open() int {
	count := 0
	for _, cell := range now.cells {
		if cell == 0 {
			count++
		}
	}
	return count
}

// openPlace picks one of the open places: there is always one after a move.
func (now *run) openPlace() int {
	left := chance(&now.random, now.open())
	for at, cell := range now.cells {
		if cell != 0 {
			continue
		}
		if left == 0 {
			return at
		}
		left--
	}
	return 0
}

func (now *run) newIsland() {
	at := now.openPlace()
	now.cells[at] = 1
	if chance(&now.random, 10) == 0 {
		now.cells[at] = 2
	}
	now.largest = max(now.largest, now.cells[at])
}

// tide says where a tide would take everything, with the places where two
// merged, and whether anything would move.
func tide(cells *sea, direction int) (after sea, merges []int, moved bool) {
	for _, line := range lines[direction] {
		next, open := 0, false
		for index, from := range line {
			cell := cells[from]
			switch {
			case cell == 0:
			case cell == rock:
				after[from] = rock
				next, open = index+1, false
			case open && cell > 0 && after[line[next-1]] == cell:
				after[line[next-1]]++
				merges = append(merges, line[next-1])
				moved, open = true, false
			default:
				to := line[next]
				next++
				after[to] = cell
				moved = moved || to != from
				open = cell > 0
			}
		}
	}
	return after, merges, moved
}

func (now *run) stuck() bool {
	for direction := range 4 {
		if _, _, moved := tide(&now.cells, direction); moved {
			return false
		}
	}
	return true
}

// step makes a move, or answers false where nothing would move.
func (now *run) step(direction int) bool {
	if now.ended {
		return false
	}
	after, merges, moved := tide(&now.cells, direction)
	if !moved {
		return false
	}
	now.cells = after
	cells := &now.cells
	now.made++
	now.merged += len(merges)
	for _, at := range merges {
		now.score += points[cells[at]]
		if cells[at] > top {
			cells[at] = 0
		}
	}
	// Crates, and the boats they fill.
	sent, grown := 0, [places]bool{}
	for at := range places {
		if !isBoat(cells[at]) {
			continue
		}
		loads := 0
		for _, each := range beside[at] {
			if slices.Contains(merges, each) {
				loads++
			}
		}
		if loads == 0 {
			continue
		}
		room, waits := -cells[at]>>4, -cells[at]&15-loads
		if waits > 0 {
			cells[at] = boat(room, waits)
			continue
		}
		cells[at] = 0
		worth := 0
		for _, each := range beside[at] {
			if cells[each] <= 0 || cells[each] >= giftTop {
				continue
			}
			cells[each]++
			grown[each] = true
			worth += points[cells[each]] * gift
		}
		now.score += worth
		now.boats += worth
		now.bestBoat = max(now.bestBoat, worth)
		sent++
	}
	if sent > 0 && now.lesson != 1 {
		for at, cell := range cells {
			if cell > 0 && cell <= washedTo && !grown[at] {
				cells[at] = 0
				now.washed++
			}
		}
	}
	now.sent += sent
	for _, cell := range cells {
		now.largest = max(now.largest, cell)
	}
	now.turnWeather()
	now.comes()
	if now.lesson == 1 && now.sent == 0 && now.stuck() {
		now.rescue()
	}
	// A lesson that was learned ends with a boat that sails.
	done := now.lesson > 0 && sent > 0 && now.learned() && (now.lesson != 1 || now.sent >= boatsFirst)
	now.ended = done || now.made >= mostMoves || now.stuck()
	return true
}

func (now *run) turnWeather() {
	if now.weather != 0 {
		if now.left--; now.left > 0 {
			return
		}
		for at, cell := range now.cells {
			if cell == rock {
				now.cells[at] = 0
			}
		}
		now.tellWeather()
		now.weather, now.comingIn = 0, nextWeather
		return
	}
	if now.comingIn == 0 {
		return
	}
	if now.comingIn--; now.comingIn > 0 {
		return
	}
	now.weather = now.coming
	now.left = lasts(now.weather, now.weathers)
	now.weathers++
	if now.weather&lane != 0 {
		now.nextBoat = 1
	}
	if now.weather&ebb != 0 {
		for index := 0; index < rocks && now.open() > 1; index++ {
			now.cells[now.openPlace()] = rock
		}
	}
}

// comes brings what is new after a move: a boat when one is due, or else an island.
func (now *run) comes() {
	boats, most := 0, 1
	for _, cell := range now.cells {
		if isBoat(cell) {
			boats++
		}
	}
	if now.lesson != 1 {
		most = boatsAtOnce(now.sent, now.weather)
	}
	due := false
	if (now.lesson != 1 || now.merged >= mergedFirst) && boats < most {
		now.nextBoat--
		due = now.nextBoat <= 0
	}
	if due {
		at, room := now.openPlace(), 2
		now.nextBoat = laneBoat
		if now.weather&lane == 0 {
			room = min(2+now.came, 5)
			if now.lesson == 1 {
				room = min(room, 4)
			}
			now.came++
			now.nextBoat = nextBoat
		}
		now.cells[at] = boat(room, room)
	} else {
		now.newIsland()
	}
	if now.weather&swell != 0 && now.open() > 0 {
		now.newIsland()
	}
}

// rescue is the wave that makes room in the first lesson.
func (now *run) rescue() {
	least := top
	for _, cell := range now.cells {
		if cell > 0 {
			least = min(least, cell)
		}
	}
	for at, cell := range now.cells {
		if cell > 0 && cell <= max(2, least) {
			now.cells[at] = 0
		}
	}
}

// forecast is the first weathers a seed brings, however it is played.
func forecast(seed uint32, count int) []int {
	now, told := newRun(seed, 0), []int{}
	for range count {
		told = append(told, now.coming)
		now.weathers++
		now.tellWeather()
	}
	return told
}

// replay plays moves again from a seed; false where a move could not have been made.
func replay(seed uint32, moves string, lesson int) (*run, bool) {
	if lesson < 0 || lesson > lessons || len(moves) > mostMoves {
		return nil, false
	}
	now := newRun(seed, lesson)
	for index := range len(moves) {
		if moves[index] < '0' || moves[index] > '3' || !now.step(int(moves[index]-'0')) {
			return nil, false
		}
	}
	return now, true
}
