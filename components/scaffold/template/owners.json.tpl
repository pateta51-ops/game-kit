[
  {
    "id": "stub-count-owner",
    "owner": ["src/engine/rules.ts"],
    "match": "\\.count\\s*(?:\\+=|-=|=[^=])",
    "hook": "mutate state.count only inside src/engine/rules.ts"
  }
]
