// Shared by games, with nothing of this one in it: a ranking as a list.
export function drawRanking(list, { ranking, mine }, { say, number }, most = 10) {
  const top = ranking.slice(0, most), rows = mine && !top.some((each) => each.mine) ? [...top.slice(0, most > 5 ? most : most - 0), { ...mine, apart: true }] : top;
  list.replaceChildren(...rows.map((each) => {
    const line = document.createElement("li");
    const part = (kind, text) => { const span = document.createElement("span"); span.className = kind; span.textContent = text; return span; };
    line.classList.toggle("mine", each.mine);
    line.classList.toggle("apart", each.apart === true);
    if (each.place <= 3) line.dataset.place = each.place;
    line.append(part("place", number(each.place)), part("name", each.name || say(each.mine ? "you" : "nameless")));
    if (each.mine && each.name) line.append(part("tag", say("you")));
    line.append(part("score", number(each.score)));
    return line;
  }));
}
