export interface SandboxChapterManuscript {
  progressUnit: number;
  chapterTitle: string;
  pageLabel: string;
  paragraphs: string[];
  /** Exact substrings inside `paragraphs` highlighted in warm amber and tethered to margin notes */
  highlights: string[];
}

/**
 * Pre-seeded 20-chapter literary mystery mini-book for "The Glass Lighthouse" (Clara Vance).
 * Used on the Landing Page Dual-Pane Reading Room (/) and available as a 1-click sample book
 * inside real clubs (/club/[code]) so every chapter renders with authentic Direction A drop-cap
 * typesetting, inline amber highlights, and tethered margin notes.
 */
export const THE_GLASS_LIGHTHOUSE_MANUSCRIPT: readonly SandboxChapterManuscript[] =
  [
    {
      progressUnit: 1,
      chapterTitle: "The Ferry to Oakhaven",
      pageLabel: "Page 12",
      highlights: [
        "the glass tower caught the last copper band of sunset and held it long after the harbor went dark",
      ],
      paragraphs: [
        "The evening ferry docked at Oakhaven forty minutes late, its horn rolling low across the basalt breakwaters. From the upper rail, Clara watched the headland emerge through the salt mist: a narrow stone spine crowned by a structure no maritime manual had ever recommended building out of blown glass.",
        "Even from half a mile offshore, the glass tower caught the last copper band of sunset and held it long after the harbor went dark. Harbor Master Finch stood waiting beside the bollards with an unlit storm lantern and a ledger tucked beneath his oiled coat, watching the gangplank as though expecting someone else.",
      ],
    },
    {
      progressUnit: 2,
      chapterTitle: "Venetian Glass & Salt",
      pageLabel: "Page 29",
      highlights: [
        "A lighthouse built of Venetian glass doesn't warn ships away from the reef—it lets the reef watch who's coming.",
      ],
      paragraphs: [
        "Inside the base rotunda, the air smelled of cold brine and linseed oil. Clara traced the hairline ribs of the curved mullions; each pane had been cast in Murano in 1928 and shipped north in crates packed with dried kelp.",
        "Old Jonas did not look up from his brass polish when she asked why her grandfather had refused granite. \"A lighthouse built of Venetian glass doesn't warn ships away from the reef—it lets the reef watch who's coming,\" he murmured, setting the rag down beside a cracked barometer.",
      ],
    },
    {
      progressUnit: 3,
      chapterTitle: "The Foghorn & Page 44",
      pageLabel: "Page 46",
      highlights: [
        "Harbor Master Finch closed the water-stained logbook before Clara could read the missing folio at page 44",
      ],
      paragraphs: [
        "At dusk the foghorn began its three-minute cadence, vibrating through the iron floorboards until the porcelain cups rattled on the shelf. Rain hammered the curved glass walls in sheets that turned the coastal pines into smeared ink.",
        "Across the chart table, Harbor Master Finch closed the water-stained logbook before Clara could read the missing folio at page 44. He claimed the November squall had torn it free, yet the linen binding along the spine bore a razor-clean edge, dry as winter paper.",
      ],
    },
    {
      progressUnit: 4,
      chapterTitle: "The Reef at Low Water",
      pageLabel: "Page 64",
      highlights: [
        "three iron mooring rings driven into the submerged shelf where no charted vessel had ever anchored",
      ],
      paragraphs: [
        "Dawn drained the cove to a sheet of pewter. Clara descended the slick granite steps with her surveyor's compass, counting the tide marks etched into the seawall by three generations of keepers.",
        "Beneath the kelp fronds she found three iron mooring rings driven into the submerged shelf where no charted vessel had ever anchored. Someone had been landing cargo directly beneath the lantern tower, out of sight of the customs quay.",
      ],
    },
    {
      progressUnit: 5,
      chapterTitle: "Inventory of the Watchroom",
      pageLabel: "Page 81",
      highlights: [
        "a second set of prism weights wrapped in oiled canvas behind the kerosene drums",
      ],
      paragraphs: [
        "The watchroom smelled of warm brass and soot. Clara cataloged the spare wicks, the spare mercury float, and a drawer of unmailed telegrams addressed to a maritime insurer in Antwerp.",
        "Behind the kerosene drums she uncovered a second set of prism weights wrapped in oiled canvas behind the kerosene drums—machined to turn the Fresnel carriage half an hour faster than the Admiralty tables allowed.",
      ],
    },
    {
      progressUnit: 6,
      chapterTitle: "A Late Evening at the Lantern Room",
      pageLabel: "Page 98",
      highlights: [
        "wet footprints stopped dead in the center of the locked lantern room",
        "the keeper was winding the brass clock backwards by a quarter turn",
      ],
      paragraphs: [
        "At eleven o'clock Clara climbed to the gallery with a fresh wick trim. Through the rain-streaked interior transom she saw Jonas standing beneath the pendulum housing; without glancing at the dial, the keeper was winding the brass clock backwards by a quarter turn until the escapement clicked twice.",
        "When she unlocked the heavy bronze hatch ten minutes later, the lantern room stood empty—yet a trail of wet footprints stopped dead in the center of the locked lantern room, right beside the iron ring of the trapdoor that led nowhere except the solid stone drum.",
      ],
    },
    {
      progressUnit: 7,
      chapterTitle: "The Customs Quay",
      pageLabel: "Page 116",
      highlights: [
        "every hull registered lost on the Oakhaven shoals carried the same underwriter's wax counter-seal",
      ],
      paragraphs: [
        "In town the harbor clerk refused to produce the 1928 salvage manifests until Clara mentioned the Antwerp syndicate by name. Slowly he slid a bundle of yellowed shipping bills across the counter.",
        "Spread beneath the green banker's lamp, every hull registered lost on the Oakhaven shoals carried the same underwriter's wax counter-seal—and every wreck had occurred on a moonless Tuesday.",
      ],
    },
    {
      progressUnit: 8,
      chapterTitle: "The Conservatory on the Cliff",
      pageLabel: "Page 135",
      highlights: [
        "its domed roof had been glazed to the exact focal angle of the lighthouse beam",
      ],
      paragraphs: [
        "Half a mile north of the headland stood the abandoned botanical conservatory built by the old shipping magnate. Wild ivy choked the wrought-iron doors, but the interior glass remained oddly spotless.",
        "Standing beneath the rusted iron ribs, Clara realized its domed roof had been glazed to the exact focal angle of the lighthouse beam, as though the house had been built not to grow orchids, but to catch a signal.",
      ],
    },
    {
      progressUnit: 9,
      chapterTitle: "The Spiral Staircase",
      pageLabel: "Page 154",
      highlights: [
        "the hollow cast-iron newel post concealed a counterweighted dumbwaiter shaft",
        "the prism lenses were projecting a cipher onto the cliffside conservatory at high tide",
      ],
      paragraphs: [
        "Clara returned to the lantern room with chalk dust and a plumb line. Tapping the central column, she heard a metallic echo that no masonry core could produce: the hollow cast-iron newel post concealed a counterweighted dumbwaiter shaft descending straight into the sea cave.",
        "Worse still, when she rotated the shuttered brass hood toward the northern cliffs, the amber reflection split cleanly into three narrow bands—proving the prism lenses were projecting a cipher onto the cliffside conservatory at high tide.",
      ],
    },
    {
      progressUnit: 10,
      chapterTitle: "Salt & Silver Nitrate",
      pageLabel: "Page 172",
      highlights: [
        "a darkroom table beneath the boathouse arches where cargo manifests were photographed before sinking",
      ],
      paragraphs: [
        "At low water Clara waded through the sea cave beneath the reef. Behind a timber bulkhead hung lanterns dimmed with red cloth and trays of fixer still smelling faintly of vinegar.",
        "It was a darkroom table beneath the boathouse arches where cargo manifests were photographed before sinking—proving the crates were emptied in the cove hours before the hull ever struck the rocks.",
      ],
    },
    {
      progressUnit: 11,
      chapterTitle: "Jonas's Confession",
      pageLabel: "Page 191",
      highlights: [
        "he had been keeping the clock off by seventeen minutes to warn the fishing trawlers away from the fake beam",
      ],
      paragraphs: [
        "Jonas did not run when Clara set the spare prism weights on the kitchen table. His hands shook as he poured two tin mugs of black tea, his eyes fixed on the sleet outside.",
        "For eleven years, he admitted, he had been keeping the clock off by seventeen minutes to warn the fishing trawlers away from the fake beam—the only quiet rebellion left to a keeper whose family lived in the syndicate's cottages.",
      ],
    },
    {
      progressUnit: 12,
      chapterTitle: "Tuesday's Alibi, Wednesday's Tide",
      pageLabel: "Page 210",
      highlights: [
        "Every alibi in Oakhaven was true—they were simply testifying about Tuesday while the tide table belonged to Wednesday.",
      ],
      paragraphs: [
        "Laying the harbor log beside Jonas's penciled tidal margins, the whole deception snapped into focus. By shifting the clock pendulum before each squall, the conspirators had moved the official timestamp of high water across midnight.",
        "Clara underlined the final entry in red ink. Every alibi in Oakhaven was true—they were simply testifying about Tuesday while the tide table belonged to Wednesday.",
      ],
    },
    {
      progressUnit: 13,
      chapterTitle: "The Iron Safe",
      pageLabel: "Page 229",
      highlights: [
        "Finch's brass key did not match the quay house—it matched the submerged boathouse lock",
      ],
      paragraphs: [
        "Rain lashed the harbor office as Clara confronted Harbor Master Finch with the altered tide tables. For a long moment only the ticking of the regulator clock answered her.",
        "Instead of denying it, Finch reached into his coat pocket and laid an iron ring on the blotter. Finch's brass key did not match the quay house—it matched the submerged boathouse lock beneath the Glass Lighthouse.",
      ],
    },
    {
      progressUnit: 14,
      chapterTitle: "The Beeswax Ledger",
      pageLabel: "Page 248",
      highlights: [
        "Harbor Master Finch opened the iron safe and pulled out page 44 still completely dry inside a sealed beeswax envelope",
        "Clara hadn't inherited the Glass Lighthouse by chance—she had designed the replacement lens to expose the syndicate",
      ],
      paragraphs: [
        "Inside the flooded vault beneath the reef, the water lapped against the lower hinges of the wall safe. Working by pocket torch, Harbor Master Finch opened the iron safe and pulled out page 44 still completely dry inside a sealed beeswax envelope—bearing every signature of the Antwerp insurance syndicate.",
        "Finch looked up at her with sudden, quiet astonishment as Clara unfolded her own optical blueprints beside the ledger. Clara hadn't inherited the Glass Lighthouse by chance—she had designed the replacement lens to expose the syndicate before the autumn gale arrived.",
      ],
    },
    {
      progressUnit: 15,
      chapterTitle: "The Replacement Lens",
      pageLabel: "Page 266",
      highlights: [
        "the new Venetian crystal element inverted the cipher beam straight back across the harbor",
      ],
      paragraphs: [
        "With Jonas's help, Clara hoisted the crated replacement prism up the central shaft before dusk. Every brass bolt seated with a crisp, bell-like chime.",
        "When they struck the mantle, the new Venetian crystal element inverted the cipher beam straight back across the harbor—illuminating the moored salvage launch in broad amber daylight.",
      ],
    },
    {
      progressUnit: 16,
      chapterTitle: "The Signal Across the Sound",
      pageLabel: "Page 284",
      highlights: [
        "the coast guard cutter answered from two miles beyond the breakwater",
      ],
      paragraphs: [
        "Three long flashes, two short, repeated on the minute. Down at the stone pier, men shouted and threw lines off the bollards, realizing the beam was no longer theirs to command.",
        "Out past the black tooth of the reef, the coast guard cutter answered from two miles beyond the breakwater, its white searchlight sweeping across the glass tower like a salute.",
      ],
    },
    {
      progressUnit: 17,
      chapterTitle: "The Storm Breaks",
      pageLabel: "Page 301",
      highlights: [
        "the syndicate's tug grounded cleanly on the mudflat with the stolen manifests still aboard",
      ],
      paragraphs: [
        "The autumn squall hit at midnight, driving horizontal rain against the Murano glass panes until the entire tower sang like a crystal goblet.",
        "Without the falsified tide beam to guide them through the narrow channel, the syndicate's tug grounded cleanly on the mudflat with the stolen manifests still aboard.",
      ],
    },
    {
      progressUnit: 18,
      chapterTitle: "Morning in the Rotunda",
      pageLabel: "Page 318",
      highlights: [
        "page 44 was entered into the admiralty record beside Jonas's true tide notebooks",
      ],
      paragraphs: [
        "By morning the wind dropped to a crisp northern breeze and the bay cleared to pale glass. Officials from the maritime court climbed the granite steps with leather satchels.",
        "On the chart table, page 44 was entered into the admiralty record beside Jonas's true tide notebooks, closing eleven years of ghosts in a single morning.",
      ],
    },
    {
      progressUnit: 19,
      chapterTitle: "The True Clock",
      pageLabel: "Page 334",
      highlights: [
        "Jonas wound the brass pendulum forward to the exact minute of the meridian",
      ],
      paragraphs: [
        "At noon the harbor bells rang across Oakhaven. Up in the watchroom, Jonas wound the brass pendulum forward to the exact minute of the meridian and set the escapement free.",
        "For the first time in a decade, the lighthouse clock and the sea agreed on what hour it was.",
      ],
    },
    {
      progressUnit: 20,
      chapterTitle: "High Tide at Oakhaven",
      pageLabel: "Page 348",
      highlights: [
        "the glass tower turned the sunset into a steady white beam that belonged to every ship on the coast",
      ],
      paragraphs: [
        "Clara stood on the iron catwalk as the evening ferry pulled out across the calm sound. Far below, the tide rose cleanly over the basalt shelf, covering the old mooring rings for good.",
        "Behind her, the glass tower turned the sunset into a steady white beam that belonged to every ship on the coast—bright, honest, and impossible to hide.",
      ],
    },
  ];

export function getSandboxChapterManuscript(
  unit: number
): SandboxChapterManuscript {
  const clamped = Math.max(
    1,
    Math.min(THE_GLASS_LIGHTHOUSE_MANUSCRIPT.length, Math.round(unit))
  );
  return (
    THE_GLASS_LIGHTHOUSE_MANUSCRIPT[clamped - 1] ??
    THE_GLASS_LIGHTHOUSE_MANUSCRIPT[0]
  );
}
