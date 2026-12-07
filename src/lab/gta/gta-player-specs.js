export const PLAYER_SKIN = Object.freeze({
    id: 29,
    key: "wmydrug",
    label: "Drug Dealer",
    palette: Object.freeze({
        hoodieLight: "#b8b8b8",
        hoodieMid: "#a8a8a8",
        hoodieShadow: "#8c8c8c",
        hoodInner: "#55575b",
        drawstring: "#8f8f8f",
        tee: "#f2f2f0",
        jeansLight: "#4d6390",
        jeansMid: "#2f4470",
        jeansDark: "#1d2a45",
        jeansStitch: "#6f82a6",
        capCrown: "#17181c",
        capBrim: "#101114",
        sneakerUpper: "#eef0f2",
        sneakerShade: "#c9cdd2",
        sneakerAccent: "#2a2d33",
        sneakerSole: "#e2e4e7",
        skinLight: "#d6a888",
        skinMid: "#c99878",
        skinShadow: "#b08263",
        hand: "#c99a7b",
        stubble: "#3b2a20"
    }),
    hoodieHemY: 0.89,
    teeRings: Object.freeze([
        Object.freeze({ y: 0.83, z: 0.007, rx: 0.236, rz: 0.158, bones: Object.freeze([["hips", 1.0]]) }),
        Object.freeze({ y: 0.875, z: 0.006, rx: 0.212, rz: 0.138, bones: Object.freeze([["hips", 0.9], ["spine", 0.1]]) }),
        Object.freeze({ y: 0.93, z: 0.005, rx: 0.205, rz: 0.132, bones: Object.freeze([["hips", 0.75], ["spine", 0.25]]) })
    ]),
    pantLegX: 0.118,
    pantLegRings: Object.freeze([
        Object.freeze({ y: 0.042, z: 0.012, rx: 0.11, rz: 0.124, v: 0.02, xScale: 1, bones: Object.freeze([["shin", 0.8], ["foot", 0.2]]) }),
        Object.freeze({ y: 0.1, z: 0.004, rx: 0.113, rz: 0.122, v: 0.09, xScale: 1, bones: Object.freeze([["shin", 1.0]]) }),
        Object.freeze({ y: 0.25, z: 0.0, rx: 0.112, rz: 0.12, v: 0.25, xScale: 1, bones: Object.freeze([["shin", 1.0]]) }),
        Object.freeze({ y: 0.42, z: 0.004, rx: 0.111, rz: 0.12, v: 0.44, xScale: 1, bones: Object.freeze([["shin", 0.82], ["thigh", 0.18]]) }),
        Object.freeze({ y: 0.49, z: 0.006, rx: 0.112, rz: 0.12, v: 0.52, xScale: 1, bones: Object.freeze([["thigh", 0.52], ["shin", 0.48]]) }),
        Object.freeze({ y: 0.62, z: 0.002, rx: 0.113, rz: 0.124, v: 0.68, xScale: 1, bones: Object.freeze([["thigh", 0.9], ["hips", 0.1]]) }),
        Object.freeze({ y: 0.75, z: 0.0, rx: 0.114, rz: 0.122, v: 0.84, xScale: 0.96, bones: Object.freeze([["thigh", 0.72], ["hips", 0.28]]) }),
        Object.freeze({ y: 0.85, z: 0.0, rx: 0.11, rz: 0.114, v: 0.96, xScale: 0.86, bones: Object.freeze([["hips", 0.75], ["thigh", 0.25]]) })
    ]),
    cap: Object.freeze({
        crownRadius: 0.104,
        crownScale: Object.freeze([0.97, 0.9, 1.2]),
        crownCenter: Object.freeze([0, 0.12, -0.004]),
        crownThetaFraction: 0.56,
        brimHalfWidth: 0.082,
        brimLength: 0.11,
        brimBackZ: 0.068,
        brimY: 0.112,
        brimTilt: 0.18,
        brimCurve: 1.6,
        brimThickness: 0.008
    })
});
