const TAGLINES = [
    "Subscription? No, this is Meteor.",
    "Minimalist. No Login. Meteor.",
    "No login. No pay. Just build.",
    "Your open AI and STEM playground.",
    "Many Labs. One Place. Zero Login.",
    "Chat, build, and experiment. Free.",
    "Instant. Open. Meteor.",
    "Free, and it stays that way."
];

const el = document.getElementById("tagline");
if (el) el.textContent = TAGLINES[Math.floor(Math.random() * TAGLINES.length)];