# Document API, part 1: upload

## 1. Create the Supabase project
1. Sign in at https://supabase.com/dashboard and create a project (the Free plan is enough).
2. Copy the project URL from the **Connect** button. It looks like `https://abcd.supabase.co`.
3. Open **Settings > API Keys** and copy a **secret** key. It starts with `sb_secret_`.
   Do not use the `publishable` key, and never paste the secret key in a chat or in React code.

You don't need to create the bucket. The setup script in step 4 does it.

## 2. Copy the files into `server/`
| File | New or replace |
| --- | --- |
| `server.js` | Replace (only 2 lines added) |
| `config/supabase.js` | New |
| `services/storageService.js` | New |
| `services/fileTypes.js` | New |
| `middleware/uploadFile.js` | New |
| `controllers/documentController.js` | New |
| `routes/documentRoutes.js` | New |
| `scripts/setupStorage.js` | New |

Add the lines from `env-additions.txt` to `server/.env` and fill in the URL and the secret key.

## 3. Install (in the `server` folder)
    node -v
    npm install multer @supabase/supabase-js

`node -v` must show v22 or higher, because the Supabase package needs it.

## 4. Check the storage
    node scripts/setupStorage.js

You should see PASS 1 to PASS 4.

## 5. Test the upload
Start the server with `npm run dev`, log in as Admin and copy the token.

1. **POST** `http://localhost:5000/api/documents`
2. **Auth > Bearer**: paste the token.
3. **Body > Form**: tick **Files**, name the file field `file` and choose a PDF, DOCX or TXT.
4. Optional text fields: `document_title`, `document_description`, `document_customer` (a customer id).

| Test | Expected |
| --- | --- |
| A. PDF as Admin | 201, and the file appears in Supabase > Storage > documents |
| B. The same without a token | 401 |
| C. An image (.png) | 400, only PDF, DOCX and TXT are allowed |
| D. A .png renamed to .pdf | 400, the contents do not match |
| E. As Employee, with a customer not linked to their tasks | 400, the linked customer does not exist |

If Thunder Client cannot attach a file, run this in Command Prompt instead:

    curl -X POST http://localhost:5000/api/documents -H "Authorization: Bearer YOUR_TOKEN" -F "file=@C:\path\to\file.pdf"

# Document API, part 2: list, view, download, edit, archive

Nothing to install and nothing to add to `.env`.

## 1. Copy the files into `server/`
| File | New or replace |
| --- | --- |
| `services/documentAccess.js` | New: every rule about who sees and changes what |
| `services/storageService.js` | Replace (adds download links) |
| `controllers/documentController.js` | Replace (upload is unchanged, 4 functions added) |
| `routes/documentRoutes.js` | Replace (4 routes added) |

Restart the server with `npm run dev`.

## 2. The endpoints
| Request | What it does |
| --- | --- |
| GET `/api/documents` | List. Optional: `search`, `customer`, `uploadedBy=me`, `status=Archived`, `page`, `limit` |
| GET `/api/documents/:id` | Details of one document |
| GET `/api/documents/:id/download` | A link that downloads the file and works for 60 seconds |
| GET `/api/documents/:id/download?view=true` | The same, but the file opens in the browser |
| PATCH `/api/documents/:id` | Change `document_title`, `document_description`, `document_customer` or `document_status` |

## 3. Who can do what
| Role | Sees | Can edit and archive |
| --- | --- | --- |
| Admin | Everything | Everything |
| Manager | Uploaded by them or their team | Everything they see |
| Employee | Uploaded by them, or linked to a customer from their tasks | Only what they uploaded |

## 4. Tests in Thunder Client
Send the token under **Auth > Bearer**, as before. `ID` is a `document_id` from test A.

| Test | Expected |
| --- | --- |
| A. Admin: GET `/api/documents` | 200, all documents |
| B. Employee: GET `/api/documents` | 200, only their own and their customers' documents |
| C. Employee: GET `/api/documents/ID` of a document missing from B | 404, Document not found |
| D. Admin: GET `/api/documents/ID/download`, then open the `url` in a browser within 60 seconds | The file downloads |
| E. Open the same `url` after 60 seconds | Supabase refuses it |
| F. Admin: PATCH `/api/documents/ID` with JSON `{ "document_title": "New title" }` | 200, new title |
| G. Admin: PATCH the same with `{ "document_status": "Archived" }`, then repeat A | 200, and the document is gone from the list |
| H. Admin: GET `/api/documents?status=Archived` | The archived document is there |
| I. Admin: PATCH with `{ "document_status": "Active" }` | 200, the document is back |

"Sample Policy Document" may appear in your list. The old `testDocument.js` script made that
record without a real file, so its download answers 404, "The stored file for this document is missing."
