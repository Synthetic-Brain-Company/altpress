// Placeholder for a command that a later phase builds. Prints where it comes from and exits 0.
const [name = "this command", phase = "a later phase"] = process.argv.slice(2);
console.log(`${name} is not set up yet. It arrives in ${phase}. See docs/ROADMAP.md.`);
