# Peira: 170 additions

The owner asked twice for 85 features that the app was missing: on 26 December 2026 (1 to 85) and on 27 December 2026 (86 to 170). None of them changes the contracts, so the deployed arena is the same. Nothing from "Out of scope" in [PRD.md](PRD.md) was added.

## 1 to 85, on 26 December

They fill in the seven parts of the app in [PRD.md](PRD.md).

The numbers are also in the names of the tests in `app/tests/browser/features.spec.ts`, which uses each of them in a real browser against testnet.

### Everywhere
1. Light look, or the same as the device
2. Larger text
3. Keyboard shortcuts, with a list and a way to switch the single keys off
4. Go to a bounty by its number, a sponsor's address or a code hash
5. A clear word when the connection is lost
6. "How it works", with questions and answers
7. A list of the words Peira uses

### The network page
8. Whether each server that the app needs answers, and how fast
9. What happened in the arena in the last week, with links
10. Totals: open, broken, withdrawn, attempts, locked and paid out
11. A check that the code on testnet has the published hashes

### Board
12. Search by number, sponsor, contract or function
13. Only one kind of rule
14. Only one token
15. Only Peira's practice contracts, or only others
16. Only bounties without attempts
17. Order by age, reward or attempts
18. The choice is in the address, so a view can be linked
19. Watch a bounty
20. Show only watched bounties
21. Mark what is new since the last visit
22. Save the list as CSV
23. Save the list as JSON
24. When the list was read, and a button to read it now

### Bounty page
25. Copy the link
26. Go to the bounty before or after
27. The contract's functions with their types and comments
28. Save the compiled code, after checking its hash
29. Compare the code with a file of your own
30. How long a sponsor's notice still runs
31. A calendar reminder for its end
32. Other bounties for the same code
33. Open a bounty like this one
34. Save the terms to a file, and load them again
35. The command that rehearses the attack without the app
36. Private notes, kept on the device

### Building an attack
37. Undo
38. Redo
39. Duplicate a step
40. Put a step before another
41. Remove all steps
42. Copy the attack as text
43. Load an attack from text
44. Save the attack to a file
45. Load it from a file
46. Keep attacks under a name
47. Search among many functions
48. Buttons for the usual amounts, including the edges
49. How many coins the steps let the contract take
50. A link that brings the attack along; the reader decides whether to load it

### Rehearsing
51. Run only the first steps
52. The last 20 rehearsals, to bring back
53. Compare with the rehearsal before
54. How far the hunter is from breaking "no profit"
55. What the network asks for the work, beside what real strikes cost
56. How much of a transaction's computing limit it uses
57. Leave out steps that a working attack doesn't need
58. Rehearse by itself after every change
59. Go through a record one step at a time
60. Show a record as a table

### Trial page
61. Run the attack again and compare every balance
62. Check the seal: compute the fingerprint again and find it on chain
63. When it was opened and broken, and how long it held
64. Save a report in Markdown
65. Save the data as JSON
66. A layout for printing

### Opening a bounty
67. Start from a practice contract, with everything filled in
68. Start from code on testnet, by its hash or a contract's address
69. Drop a file onto the field
70. Size, hash, and which parts of Peira the contract fits
71. A suggested opening scene
72. A template for your own check, which compiles as it is
73. A reload loses nothing that was filled in
74. The network fee, before signing
75. A text to invite hunters
76. A link for a README

### First screen and levels
77. The attack that broke the vault, tried on the repaired one
78. Normal use of each level's contract
79. Line numbers, a way to each function, and a button to copy the code
80. The vault's code on the first screen

### Yours
81. Both throwaway accounts with their balances, and test money for them
82. The bounties you opened
83. The bounties you broke, and what you were paid
84. A backup of the accounts and sealed attacks, and a way to restore it
85. Two new accounts

## 86 to 170, on 27 December

The numbers are in the names of the tests in `app/tests/more.test.ts` and `app/tests/browser/more.spec.ts`; 162 is in `features.spec.ts`. The browser tests use testnet itself.

### Everywhere
86. Stronger contrast
87. No motion, also where the device has no such setting
88. Dates and times in UTC
89. Whole addresses instead of shortened ones
90. Your own names for addresses, shown wherever an address appears
91. Go to a trial: "trial 12"
92. The bounties opened lately, in the same window
93. A word on every page when a watched bounty changes, while the app is open
94. Keys for the next bounty or trial, the one before, and watching

### Help
95. Search the questions and words
96. A link to one answer

### The network page
97. How long a ledger takes, and when the newest closed
98. What priority costs at the moment
99. Whether the arena holds every reward it owes
100. Only one kind of event
101. Events for each day of the week
102. The events as CSV
103. The bounties counted by contract
104. The bounties counted by rule

### Board
105. Rewards of at least some amount
106. Only open, broken or withdrawn ones
107. With or without a sponsor's notice
108. Without your own
109. Hide a bounty, and bring it back
110. Keep a view under a name
111. Pick an open bounty at random
112. Up to three bounties side by side
113. The open bounties as a table
114. Copy the list as Markdown
115. The rewards of the list added up
116. Marks for bounties that are yours, have notes or were rehearsed

### Bounty page
117. When it was opened, and for how long it has been open
118. How long the network keeps its record
119. Every seal, and from how many accounts
120. What differs from other bounties for the same code
121. What else the sponsor has posted
122. How the contract was built, as its file says
123. What the contract can use, such as time or chance, that can make a strike differ from a rehearsal
124. The contract's own error numbers with their names
125. A badge as an SVG picture
126. A summary in Markdown
127. How far you are with it

### Building an attack
128. Sums in amounts: `2 * 1000 + 1`, `max`, `2^64 - 1`
129. Buttons for what hunter and contract held after the last rehearsal
130. Buttons for the usual numbers (`u32`)
131. Put a step first or last
132. Do a step several times in a row
133. Change an amount in every step
134. Begin with what the victim did
135. The contract's comments beside its functions
136. Add loaded steps at the end
137. Copy the attack as sentences
138. A word when exactly these steps were rehearsed before

### Rehearsing
139. Run it without one step
140. Why a step failed
141. Which coins moved in each step, and whom the contract called
142. A chart of the balances
143. Play a record step by step
144. What the work consists of: computing, records and bytes
145. Save a rehearsal to a file
146. Rehearse a working attack on other open bounties for the same code
147. Forget the earlier rehearsals

### Trial page
148. Go to the trial before or after
149. Load the attack at another open bounty
150. The attack as a Rust test, which fails until the contract is repaired
151. What the network took for each transaction
152. A link to one step

### Opening a bounty
153. Help with choosing the rule
154. Empty the form
155. What the account holds after the opening
156. Save an unfinished bounty to a file, with its code, and load it again
157. What changed since the file chosen before
158. A word if this code has open bounties already
159. The command that opens it without the app

### First screen and levels
160. Find text in a contract's code
161. Save the code, and wrap its long lines
162. The line that was moved to repair the vault

### Yours
163. A password for the backup
164. Disconnect the wallet
165. Send test XLM to any account
166. The last transactions of each account
167. Discard a sealed attack
168. Save what the device keeps to a file
169. Load it on another device
170. Delete it from this one

### Limits
- Why a step failed (140) and what moved (141) come from the diagnostic events of the RPC server. Without them the result is the same, but the explanation is shorter.
- The Rust test (150) uses Stellar's own token in place of the arena's play coin. We ran it for all four example attacks: it fails on each contract with its bug, and passes on the repaired vault.
- Peira has no server, so it can only tell about watched bounties (93) while a page is open.
- What a contract says about its build (122) is a claim by whoever built it.
