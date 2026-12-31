# Changelog

## [0.8.0](https://github.com/c18t-com/ai-node-factory/compare/v0.7.0...v0.8.0) (2026-12-31)


### Features

* clear the workflow chat, with undo ([#66](https://github.com/c18t-com/ai-node-factory/issues/66)) ([9acbbfb](https://github.com/c18t-com/ai-node-factory/commit/9acbbfb7477d895ad6cc899e26df8714c60c7642))

## [0.7.0](https://github.com/c18t-com/ai-node-factory/compare/v0.6.0...v0.7.0) (2026-12-30)


### Features

* suggest workflow improvements from past runs ([#63](https://github.com/c18t-com/ai-node-factory/issues/63)) ([49a429a](https://github.com/c18t-com/ai-node-factory/commit/49a429a778b4c2b1035302ed2f4de36e59134efe))

## [0.6.0](https://github.com/c18t-com/ai-node-factory/compare/v0.5.0...v0.6.0) (2026-12-29)


### Features

* give Claude only what changed in a workflow ([#61](https://github.com/c18t-com/ai-node-factory/issues/61)) ([9107701](https://github.com/c18t-com/ai-node-factory/commit/9107701210b228f21ecb466623c3719109488ad4))
* tell Claude to group its questions ([#62](https://github.com/c18t-com/ai-node-factory/issues/62)) ([4e4562f](https://github.com/c18t-com/ai-node-factory/commit/4e4562fc31536dc3ab85622a2647c99bc739541e))


### Bug Fixes

* let an agent give its report while the run waits or runs no command ([#59](https://github.com/c18t-com/ai-node-factory/issues/59)) ([76700cf](https://github.com/c18t-com/ai-node-factory/commit/76700cfb65f24fbcf9e5fa517c0bf6e07b708671))

## [0.5.0](https://github.com/c18t-com/ai-node-factory/compare/v0.4.0...v0.5.0) (2026-12-29)


### Features

* make a run that waits for an answer more visible ([#55](https://github.com/c18t-com/ai-node-factory/issues/55)) ([16cede6](https://github.com/c18t-com/ai-node-factory/commit/16cede67903f270ae48e2022fced30edefcdbd73))
* show sub-agents at work on the map ([#57](https://github.com/c18t-com/ai-node-factory/issues/57)) ([6583117](https://github.com/c18t-com/ai-node-factory/commit/6583117bbdae1a54abd1f5226e9a5ac5aa945a58))

## [0.4.0](https://github.com/c18t-com/ai-node-factory/compare/v0.3.0...v0.4.0) (2026-12-28)


### Features

* stop Claude, lift the limits of a run, and tidy past runs ([#54](https://github.com/c18t-com/ai-node-factory/issues/54)) ([b8db127](https://github.com/c18t-com/ai-node-factory/commit/b8db12769dc09ea8921c0af51e4e1a679c664b01))


### Bug Fixes

* keep the color of its state on a selected step ([#52](https://github.com/c18t-com/ai-node-factory/issues/52)) ([3d0f7fa](https://github.com/c18t-com/ai-node-factory/commit/3d0f7fa65be4e13f3003bb57056771c9feefdaed))
* keep the run going when an agent reports back ([#50](https://github.com/c18t-com/ai-node-factory/issues/50)) ([274139c](https://github.com/c18t-com/ai-node-factory/commit/274139c776178e74a12c0c8c0f71b2fc01f025c2))

## [0.3.0](https://github.com/c18t-com/ai-node-factory/compare/v0.2.1...v0.3.0) (2026-12-27)


### Features

* afficher l'état du serveur et l'activité récente des runs ([#48](https://github.com/c18t-com/ai-node-factory/issues/48)) ([b186d78](https://github.com/c18t-com/ai-node-factory/commit/b186d78bcc18a41eed472f50523bc99297be6698))
* open the files, changes and commands of a step ([#47](https://github.com/c18t-com/ai-node-factory/issues/47)) ([c4c6ba9](https://github.com/c18t-com/ai-node-factory/commit/c4c6ba9175d39b49d1d4229373415003aa0eceaa))
* show a wave from one step of a run to the next ([#45](https://github.com/c18t-com/ai-node-factory/issues/45)) ([783218f](https://github.com/c18t-com/ai-node-factory/commit/783218f571d5604dd8d57c1c7105367fddba7d12))


### Bug Fixes

* no question in the terminal for what a step allows ([#49](https://github.com/c18t-com/ai-node-factory/issues/49)) ([2537276](https://github.com/c18t-com/ai-node-factory/commit/253727627bb745fe205fc9de46779d317c13d926))

## [0.2.1](https://github.com/c18t-com/ai-node-factory/compare/v0.2.0...v0.2.1) (2026-12-26)


### Bug Fixes

* duplicate a step whose file gives no place ([#42](https://github.com/c18t-com/ai-node-factory/issues/42)) ([54067f0](https://github.com/c18t-com/ai-node-factory/commit/54067f0a2a72bbf8a1c68f4fa32a0ec317d1f5b4))
* let a run be resumed as soon as its session is stopped ([#38](https://github.com/c18t-com/ai-node-factory/issues/38)) ([705b6e5](https://github.com/c18t-com/ai-node-factory/commit/705b6e565258ca9841e0f2097c98b6e0815c1ffc))
* run an accepted command that leaves out its cd ([#35](https://github.com/c18t-com/ai-node-factory/issues/35)) ([20824c7](https://github.com/c18t-com/ai-node-factory/commit/20824c7dae05611a5dcc574c8fa377e79c6bd3b5))

## [0.2.0](https://github.com/c18t-com/ai-node-factory/compare/v0.1.0...v0.2.0) (2026-12-26)


### Features

* lay out what Claude says and fold the answered commands ([#29](https://github.com/c18t-com/ai-node-factory/issues/29)) ([14bde1d](https://github.com/c18t-com/ai-node-factory/commit/14bde1db38c49e3419975730d2dcfc4f93d897e1))
* let Claude show a file during a run ([#30](https://github.com/c18t-com/ai-node-factory/issues/30)) ([ee6dd90](https://github.com/c18t-com/ai-node-factory/commit/ee6dd90b5911369b201af03f433edbbb63869895))
* set the options of every Claude step once ([#31](https://github.com/c18t-com/ai-node-factory/issues/31)) ([05e828d](https://github.com/c18t-com/ai-node-factory/commit/05e828daacede7c4048be4bc096fdca1d1a26fc8))
* show the links of the selected step ([#27](https://github.com/c18t-com/ai-node-factory/issues/27)) ([ae63404](https://github.com/c18t-com/ai-node-factory/commit/ae63404fcd88bfc025dd829865be8c65ae33ccd2))
* start the server with the skill and list the sessions ([#32](https://github.com/c18t-com/ai-node-factory/issues/32)) ([8ce091b](https://github.com/c18t-com/ai-node-factory/commit/8ce091bc015e8a86fb38eed4d13f34f89164a3dc))
