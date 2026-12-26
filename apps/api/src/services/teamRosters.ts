export interface TeamRoster {
  batters: string[];
  bowlers: string[];
}

const TEAM_ROSTERS: Record<string, TeamRoster> = {
  IND: {
    batters: [
      "R. Sharma",
      "Y. Jaiswal",
      "V. Kohli",
      "S. Yadav",
      "R. Pant",
      "H. Pandya",
      "R. Jadeja",
      "A. Patel",
      "K. Yadav",
      "J. Bumrah",
      "M. Siraj",
    ],
    bowlers: ["J. Bumrah", "M. Siraj", "H. Pandya", "A. Patel", "K. Yadav"],
  },
  AUS: {
    batters: [
      "T. Head",
      "M. Marsh",
      "S. Smith",
      "G. Maxwell",
      "M. Stoinis",
      "J. Inglis",
      "T. David",
      "P. Cummins",
      "M. Starc",
      "A. Zampa",
      "J. Hazlewood",
    ],
    bowlers: ["M. Starc", "J. Hazlewood", "P. Cummins", "A. Zampa", "G. Maxwell"],
  },
};

export function getTeamRoster(team: string): TeamRoster {
  return (
    TEAM_ROSTERS[team] ?? {
      batters: Array.from({ length: 11 }, (_, i) => `${team} Batter ${i + 1}`),
      bowlers: Array.from({ length: 5 }, (_, i) => `${team} Bowler ${i + 1}`),
    }
  );
}
