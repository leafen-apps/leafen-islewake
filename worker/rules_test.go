package main

// The recorded runs, down to the last place of the sea: go test ./...

import (
	"encoding/json"
	"os"
	"testing"
)

func TestRecordedRuns(t *testing.T) {
	data, err := os.ReadFile("../tests/runs.json")
	if err != nil {
		t.Fatal(err)
	}
	recorded := []struct {
		Name   string
		Seed   uint32
		Lesson int
		Moves  string
		Out    struct {
			Score, Largest, Sent, Boats, BestBoat, Weathers, Washed, Merged int

			Ended         bool
			Random, Skies int32
			Cells         sea
			Forecast      []int
			Learned       bool
		}
	}{}
	if err := json.Unmarshal(data, &recorded); err != nil {
		t.Fatal(err)
	}
	if len(recorded) < 10 {
		t.Fatal("too few runs")
	}
	for _, each := range recorded {
		now, can := replay(each.Seed, each.Moves, each.Lesson)
		if !can {
			t.Errorf("%s: a move could not be made", each.Name)
			continue
		}
		out := each.Out
		for what, pair := range map[string][2]any{
			"score": {now.score, out.Score}, "largest": {now.largest, out.Largest}, "sent": {now.sent, out.Sent},
			"boats": {now.boats, out.Boats}, "bestBoat": {now.bestBoat, out.BestBoat}, "weathers": {now.weathers, out.Weathers},
			"washed": {now.washed, out.Washed}, "merged": {now.merged, out.Merged}, "ended": {now.ended, out.Ended},
			"random": {int32(now.random), out.Random}, "skies": {int32(now.skies), out.Skies}, "cells": {now.cells, out.Cells},
			"learned": {now.learned(), out.Learned}, "moves": {now.made, len(each.Moves)},
		} {
			if pair[0] != pair[1] {
				t.Errorf("%s: %s is %v, recorded %v", each.Name, what, pair[0], pair[1])
			}
		}
		for index, weather := range forecast(each.Seed, 4) {
			if weather != out.Forecast[index] {
				t.Errorf("%s: another forecast", each.Name)
			}
		}
	}
}
