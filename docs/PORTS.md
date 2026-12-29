# Ports

Single source of truth for every local port used by the owner's games and tools. Read docs/PORTS.md before choosing a port. block = dev server, block+1 = vite preview, block+2 = e2e (Playwright webServer default, env E2E_PORT overrides), block+3 = second e2e server, block+4..+9 = spare for that game (proof sheets, clip renderers). serve.local (4170-4299) is only for the phone build behind tailscale serve; nothing else may use 4170-4299. CI always picks a free port. 5190-5299 is for Codex worktree servers.

Before using a port, look here; a new port = the game's block or an entry in `ports.json`, in the same PR.

Generated from `ports.json` by `node tools/game-server/server.mjs ports-md`; a test fails when this file drifts.

Panel: local 4170, https://<host>:8440

Tool heavy-queue: local 6005
Tool local-llm: local 6006
Tool playtest-desk: local 6007

| Game | dev | preview | e2e | e2eAux | phone local | phone URL |
|---|---|---|---|---|---|---|
| Imperium | 6010 | 6011 | 6012 | 6013 | 4173 | https://<host> |
| Star Trek Captain's Chair | 6020 | 6021 | 6022 | 6023 | 4174 | https://<host>:8443 |
| Warp's Edge | 6030 | 6031 | 6032 | 6033 | 4175 | https://<host>:8444 |
| Rome: Fate of an Empire | 6040 | 6041 | 6042 | 6043 | 4176 | https://<host>:8445 |
| 7th Inning Stretch | 6050 | 6051 | 6052 | 6053 | 4177 | https://<host>:8446 |
| Rise of a Jarl | 6060 | 6061 | 6062 | 6063 | 4178 | https://<host>:8447 |
| Radiance | 6070 | 6071 | 6072 | 6073 | 4179 | https://<host>:8448 |
| Earthborne Rangers | 6080 | 6081 | 6082 | 6083 | 4180 | https://<host>:8449 |
| Under Falling Skies | 6090 | 6091 | 6092 | 6093 | 4181 | https://<host>:8450 |
| Unstoppable | 6100 | 6101 | 6102 | 6103 | 4182 | https://<host>:8451 |
| LotR LCG | 6110 | 6111 | 6112 | 6113 | 4183 | https://<host>:8452 |
| Astra Imperium | 6120 | 6121 | 6122 | 6123 | 4171 | https://<host>:8441 |
| Dieson Crusoe | 6130 | 6131 | 6132 | 6133 | 4172 | https://<host>:8442 |
| Dice Commandos | 6140 | 6141 | 6142 | 6143 | 4184 | https://<host>:8454 |
| Civolution | 6150 | 6151 | 6152 | 6153 | 4185 | https://<host>:8455 |
| SETI | 6160 | 6161 | 6162 | 6163 | 4186 | https://<host>:8456 |
| Deathmoor | 6170 | 6171 | 6172 | 6173 | 4187 | https://<host>:8457 |
| Voyager | 6180 | 6181 | 6182 | 6183 | 4188 | https://<host>:8458 |
| Drillers | 6190 | 6191 | 6192 | 6193 | 4189 | https://<host>:8459 |
| Lost Ruins of Arnak | 6200 | 6201 | 6202 | 6203 | 4190 | https://<host>:8460 |
| Primal: The Awakening | 6210 | 6211 | 6212 | 6213 | 4191 | https://<host>:8461 |
| Dicemancy | 6220 | 6221 | 6222 | 6223 | 4192 | https://<host>:8462 |
| Dutch Resistance - Orange Shall Overcome! | 6230 | 6231 | 6232 | 6233 | 4193 | https://<host>:8463 |
| Hunted Collection | 6240 | 6241 | 6242 | 6243 | 4194 | https://<host>:8464 |
| Small-Time Heroes | 6250 | 6251 | 6252 | 6253 | 4195 | https://<host>:8465 |
| Paranormal | 6260 | 6261 | 6262 | 6263 | 4196 | https://<host>:8466 |
| Knight Moves | 6270 | 6271 | 6272 | 6273 | 4197 | https://<host>:8467 |
| Mech Bunny | 6280 | 6281 | 6282 | 6283 | 4198 | https://<host>:8468 |
| Mission: Drive | 6290 | 6291 | 6292 | 6293 | 4199 | https://<host>:8469 |
| Okinawa | 6300 | 6301 | 6302 | 6303 | 4200 | https://<host>:8470 |
| Quests Over Coffee | 6310 | 6311 | 6312 | 6313 | 4201 | https://<host>:8471 |
| Shred of Redemption | 6320 | 6321 | 6322 | 6323 | 4202 | https://<host>:8472 |
| Spooky Double Feature | 6330 | 6331 | 6332 | 6333 | 4203 | https://<host>:8473 |
| Storybook Saga | 6340 | 6341 | 6342 | 6343 | 4204 | https://<host>:8474 |
| The Cursed Castle | 6350 | 6351 | 6352 | 6353 | 4205 | https://<host>:8475 |
| Witch Hunter | 6360 | 6361 | 6362 | 6363 | 4206 | https://<host>:8476 |
| Stonefall | 6370 | 6371 | 6372 | 6373 | 4207 | https://<host>:8477 |
