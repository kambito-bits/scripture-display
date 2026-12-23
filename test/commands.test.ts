// Tests for spoken and typed commands such as "next four verses". Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCommand } from "../src/main/commands";

/** Checks that each phrase gives this direction and count, in lower and UPPER case. */
function expectAll(direction: "next" | "previous", cases: [string, number][]) {
  for (const [said, count] of cases) {
    assert.deepEqual(parseCommand(said), { direction, count }, `"${said}"`);
    assert.deepEqual(parseCommand(said.toUpperCase()), { direction, count }, `"${said.toUpperCase()}"`);
  }
}

function expectNone(phrases: string[]) {
  for (const said of phrases) assert.equal(parseCommand(said), undefined, `"${said}"`);
}

test("moves forward", () => {
  expectAll("next", [
    ["next verse", 1],
    ["next", 1],
    ["next please", 1],
    ["okay next", 1],
    ["next one", 1],
    ["next four", 4],
    ["go to the next verse", 1],
    ["go to the next four", 4],
    ["go to the next four verses", 4],
    ["the next 10 verses", 10],
    ["okay let's read the next ten verses please", 10],
    ["Okay, let’s read the next ten verses, please.", 10],
    ["can we go to the next two verses", 2],
    ["could you please show us the next verse thank you", 1],
    ["show me the following three verses", 3],
    ["we'll go on to the next five verses now", 5],
    ["can we have the next verse please", 1],
    ["church let us turn to the next verse", 1],
    ["let's go ahead and read the next six verses", 6],
    ["we're going to read the next six verses", 6],
  ]);
});

test("moves back", () => {
  expectAll("previous", [
    ["previous verse", 1],
    ["previous", 1],
    ["the previous 3 verses", 3],
    ["go back", 1],
    ["please go back", 1],
    ["okay let's go back now", 1],
    ["go back a verse", 1],
    ["go back one", 1],
    ["go back two verses", 2],
    ["can we go back a few verses", 3],
    ["go back a couple of verses please", 2],
    ["back two verses", 2],
    ["go back to the previous verse", 1],
    ["let's go back two verses where Paul says", 2],
  ]);
});

test("understands different ways to say how many", () => {
  expectAll("next", [
    ["next couple of verses", 2],
    ["next couple verses", 2],
    ["next few verses", 3],
    ["next twenty one verses", 21],
    ["next twenty-one verses", 21],
    ["next hundred verses", 100],
    ["next one hundred verses", 100],
    ["next hundred and nineteen verses", 119],
    ["let's read the next three or four verses", 4],
    ["next verses", 1],
  ]);
});

test("the count is kept between 1 and 200", () => {
  expectAll("next", [
    ["next 200 verses", 200],
    ["next 201 verses", 200],
    ["next nine hundred verses", 200],
    ["next 99999999999999999999999 verses", 200],
  ]);
  expectNone(["next zero verses", "next 0 verses", "next 0", "go back zero verses"]);
});

test("allows for words the recogniser mishears", () => {
  expectAll("next", [
    ["next for verses", 4],
    ["go to the next fore verses", 4],
    ["let's read the next for verses where Paul says", 4],
    ["next to verses", 2],
    ["the next too verses", 2],
    ["next won verse", 1],
    ["next ate verses", 8],
    ["next four versus", 4],
    ["next four verse is", 4],
    ["next four vs", 4],
    ["next for versus", 4],
    ["next to verse is", 2],
    ["next four verse", 4],
  ]);
  expectAll("previous", [
    ["previous for verses", 4],
    ["previous to verses", 2],
    ["go back ate verses", 8],
  ]);
});

test("the sentence may carry on after a clear instruction", () => {
  expectAll("next", [
    ["let's read the next four verses where Paul says", 4],
    ["go to the next verse and look at what it says", 1],
  ]);
});

test("an invitation can come in the middle of a sentence", () => {
  expectAll("next", [
    ["that is the love of God and now let's go to the next four verses", 4],
    ["what can we say to that let's read the next two verses", 2],
    ["isn't that good can we please read the next two verses", 2],
  ]);
  expectAll("previous", [["I missed something there let's go back two verses", 2]]);
});

test("ordinary preaching is not a command", () => {
  expectNone([
    "",
    "   ",
    "in the next verse Paul says",
    "we'll come to that in the next verse",
    "next Sunday",
    "next week we have four services",
    "the next four weeks",
    "let's look at the next four weeks",
    "next to the verses",
    "the next verse of the song says",
    "the next verse is",
    "the next four verses are about love",
    "over the next four verses Paul explains",
    "before we go to the next verse",
    "don't go to the next verse",
    "last week we read the next four verses",
    "the previous pastor",
    "go back to Egypt",
    "go back to the verse about love",
    "God said go back",
    "Israel wanted to go back and now let's go back",
    "go back home",
    "go back forty years",
    "turn back",
    "following",
    "the following",
    "good morning church",
  ]);
});

test("moving on to something other than a verse is not a command", () => {
  expectNone([
    "let's move on to the next",
    "let's move on to the next one",
    "let's move on to the next point",
    "let's read next",
    "go to the next chapter",
    "next slide please",
    "the next few",
    "let's go to the next verse of the song",
  ]);
});

test("a plan for later is not a command", () => {
  expectNone([
    "we'll read the next four verses next week",
    "we'll look at the next verse in a moment",
    "next Sunday let's read the next four verses",
    "how can we read the next verse without crying",
    "they would not let us read the next verse",
  ]);
});

test("a verse number is not a count", () => {
  expectNone([
    "John 3:16",
    "John three verse sixteen",
    "go back to verse sixteen",
    "go back to verses",
    "go back verse sixteen",
    "let's go next to verse four",
    "let's look next for verses about love",
    "next verse sixteen",
  ]);
});

test("long speech is read quickly", () => {
  const started = Date.now();
  for (const words of ["please ", "let's just go ahead and ", "can we please now ", "go to the next ", "next week "]) {
    assert.equal(parseCommand(words.repeat(500) + "Sunday"), undefined);
  }
  assert.ok(Date.now() - started < 1000);
});
