# Product Requirements & Scope

## Core Goal
Building a backend only project for video content creation. There will be multiple personas saved in DB (which have details like topics they write about, refence images and more such info). Then we will have a video creation service which takes persona as an input and video content/script from user and create assets for a video. We will use diff models (hosted locally) for diff tasks such as script generation (and refining), spliting script into multiple parts and then for each part it does audio generation and image generation (which uses reference image from persona for consistency). We will then export all audio and images (names as numbered sequence for ordering) into a local directory (which will be picked up by human editor to edit and render video).

## MVP Scope (Phase 1)

## Out of Scope (Do Not Implement)