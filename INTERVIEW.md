# Fix My City interview walkthrough

## Your 45-second introduction

Fix My City is a responsive MERN application that helps residents report civic issues and track what happens next. A citizen submits a report with a photo and location. An administrator assigns it to a department, and municipal staff update the status. I used React for the forms and dashboards, Express for authorization and validation, MongoDB for persistence, and Socket.IO for live status and notification updates. The app has a local demo so I can show all three roles without external service credentials.

## Demo script

1. Sign in as **Citizen** and open **Report an issue**. Choose **Road damage**, enter an address or landmark, and optionally attach a photo.
2. Click **Use my location** and grant browser permission to see the pin and estimated accuracy. You can also choose a landmark or set the pin manually for the interview. Submit the report and note its reference number.
3. In a separate browser profile, sign in as **Administrator**. Open **All complaints**, search for the reference number, assign the report to **Roads & Infrastructure**, and choose a priority.
4. Sign in as **Municipal staff**. Open **Work queue**, find the report, and change its status to **In progress** and then **Resolved**. Add a short note when resolving it.
5. Return to the citizen account and open **Notifications**. Show the resolution update, then open the report and refresh the page to verify that its status history persists.

## How to explain the code

| Interview topic | Project example |
| --- | --- |
| Components, JSX, and props | `ReportTable` receives report data through props. It renders reusable `CategoryIcon` and `StatusBadge` components. |
| State and controlled inputs | `ReportForm` stores form values in React state. Event handlers update one field and pass the validated values to the submit function. |
| `useEffect` and cleanup | `useApi` fetches when a route or data version changes and aborts obsolete requests. `SessionProvider` removes its Socket.IO listeners and disconnects when the session changes. |
| ES6 and modern JavaScript | Destructure request fields, spread object updates, use modules, map lists to JSX, and filter reports with a text query. Use async functions for requests. |
| REST APIs, JSON, and uploads | The form sends a multipart request to `POST /api/complaints` because it includes an optional image. JSON responses carry the saved report. `PATCH /api/complaints/:id` sends JSON to update assignment or status. |
| HTML, Flexbox, and Grid | Labels associate text with inputs. Grid arranges cards and form panels. Flexbox aligns action buttons, navigation, and filters. |
| React Router and permissions | The browser redirects users based on role. Express verifies the JWT cookie, loads the account, and checks ownership or assigned department before serving private data. |
| MongoDB | Reports contain location, current status, a small event history, and votes. A geospatial index supports nearby duplicate suggestions. An atomic update saves the status and history together. |
| Real-time updates | Socket.IO lets clients know a report changed. React fetches the updated report through the same permission-checked REST API, and the citizen can read the saved history later. |
| Git and testing | Describe the feature branch and pull request workflow. Playwright runs the three-role browser demo, and the Node API tests cover permissions, duplicate suggestions, and saved notifications. |

## Questions to practise

- Which state lives in the form, and which data comes from the backend?
- Why does the real-time event prompt a refetch instead of including the complaint photo or description?
- What happens when two staff members try to edit the same report? The API compares the submitted revision to the stored one and returns a conflict if the report changed.
- How do you keep a complaint photo private? The same report access rules guard the photo endpoint, and Cloudinary uses authenticated delivery when enabled.
- What would you improve for larger usage? Add server-side pagination, load-test staff queues, and verify the optional services in an isolated environment.

## Resume entry

Built Fix My City, a responsive MERN civic issue tracker with role-based dashboards, photo and location reporting, duplicate suggestions, and live complaint updates. Verified the three-role reporting workflow with Playwright and API integration tests.
