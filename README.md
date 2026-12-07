# Threads Scheduler

A personal web application for bulk scheduling and publishing posts on Threads.

## Current status

Initial frontend scaffold. CSV preview is implemented locally; database integration, secure Threads authorization, image upload and scheduled publishing are still to be connected.

## Planned features

- CSV bulk import, including quoted multiline text cells
- Text posts and single-image posts
- Multi-part Threads chains
- IST scheduling with a 10-minute publishing cycle
- Queue management and publishing history
- Retry failed posts and prevent duplicate publishing
- Manual image storage cleanup

## Stack

- React + Vite
- Vercel hosting
- Supabase database, storage and scheduled backend
- Threads API

## Development

Install dependencies with `npm install`, then run `npm run dev`.
Uploaded the files
