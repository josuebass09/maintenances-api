# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-14

### Changed

- zod 4. The maintenance update schema no longer has a default, so an update without `intervalMonths` keeps the stored value (zod 4 applies defaults inside `.partial()`). New tests cover validation.
- ESLint 10 with a flat config (`eslint.config.mjs`) and typescript-eslint 8.
- AWS CDK, AWS SDK v3 clients, `@types/node` and `@types/aws-lambda` updated.
- A failed DynamoDB read keeps the original error as `cause`.

### Removed

- The unused `@babel/eslint-parser` dev dependency.

## [1.0.0] - 2026-12-13

### Added

- Run every stack locally on the Floci AWS emulator (`npm run local:up`, `local:deploy`, `local:smoke`).
- End-to-end smoke test through API Gateway, Lambda, DynamoDB and SES.
- CDK assertion tests for auth, billing mode, runtimes, schedule and IAM.
- Unit tests for the reminder Lambda.
- CI: lint, typecheck, tests and synth, then an E2E deploy to the emulator. Dependabot.

### Changed

- The reminder Lambda may send email only as the configured sender address.
- API Gateway stages no longer provision a cache cluster or log full request bodies.
- Renamed the CDK app from `my-cdk-project` to `maintenances-api`.

### Fixed

- Reminder emails now include the car details (the lookup used a nonexistent `id` attribute).
- PUT handlers return 400 when the path parameter is missing.

### Removed

- Unused S3 bucket stack.

## [0.0.1] - 2024-11-11

### Added

- Add the main structure of the project.

### Fixed

- Fix eslint configuration
