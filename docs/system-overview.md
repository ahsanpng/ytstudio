# System Overview

## Plan

Build one English-only MERN system for queueing, approving, scheduling,
checking, and maintaining YouTube Shorts.

## Design

- Dashboard: readiness, next actions, and health
- Queue: drafts, approvals, scheduling, failures, and recovery
- Pipeline: idea, script, fact-check, visuals/voice, render, self-check,
  approval, scheduled, uploaded
- Calendar: daily slots and empty-day guidance
- Setup: Studio login, channel confirmation, and private test upload
- Activity: auditable events and maintenance results

## Build

- MongoDB stores videos, pipeline items, settings, and events.
- Express exposes validated REST routes.
- React provides the responsive English interface.
- Node runs the API and hourly gated auto-check concept.

## Safety

- Drafts cannot upload before approval.
- Scheduled videos start private and use `publishAt`.
- Duplicate queue entries return the existing video.
- Uncertain uploads become `needs_check`; never retry blindly.
- Upload remains locked until channel and test verification pass.
- The repo contains no secrets, databases, videos, or dependencies.

## Test

- Backend API and metadata tests run without live MongoDB.
- Frontend production build is verified with Vite.
- Dry-run proves approval, scheduling, due-check, and upload gate behavior
  without changing production data.

## Maintenance

- Hourly: gated due-video check.
- Weekly: queue health, schedule coverage, automation, and failures.
- Repair clear issues without approving or uploading unapproved videos.
