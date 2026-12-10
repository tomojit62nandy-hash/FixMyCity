# Implement Phase 1 of Fix My City civic reporting

## Summary

- Build React and Tailwind dashboards for citizens, municipal staff, and administrators.
- Support registration, reporting with photos and locations, assignment, priority, progress, and notifications.
- Add community reports, duplicate suggestions, voting, and role-specific report access.
- Provide local MongoDB setup and opt-in Cloudinary, Google Maps, and Sentry adapters.
- Add API and Playwright coverage, GitHub Actions configuration, and English-language setup and interview documentation.

## Review

- Verify the build with `npm run build`.
- Verify the API with `npm test`.
- Verify the three-role workflow and mobile navigation with `npm run test:e2e`.
- Review the configured providers in an isolated environment before enabling them with live credentials.
