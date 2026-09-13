# ComfyUI MiniMax H3 SLA Performance & Quality Benchmark Report

**Project ID**: 86  
**Persona ID**: 1 (2D Flat Vector)  
**Reference Image**: `storage/personas/1/1_character_sheet_with_bow_tie.jpg`  
**Base Workflow**: `comfyui-minimax-h3/workflows/h3-singularity-SLA-API.json`  
**Date**: 2026-09-13T09:08:06.450Z  
**Total Configurations Tested**: 4  
**Total Video Clips Generated**: 12 clips  

---

## Executive Summary & Speed Comparison

| Config ID | Configuration Name | Total Video Gen Time | Avg Time / Clip | Speed vs Baseline | Stitching Time | Total Elapsed |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **1** | `config_1_base_sla` | **1084.1s** (18.07 min) | 361.4s | **Baseline (100%)** | 1.1s | 1085.1s (18.09 min) |
| **2** | `config_2_add_easy_cache` | **1041.9s** (17.36 min) | 347.3s | ⚡ -3.9% (1.04x) | 1.0s | 1042.9s (17.38 min) |
| **3** | `config_3_add_sol_attn` | **927.5s** (15.46 min) | 309.2s | ⚡ -14.4% (1.17x) | 1.0s | 928.4s (15.47 min) |
| **4** | `config_4_add_easy_cache_and_sol_attn` | **909.2s** (15.15 min) | 303.1s | ⚡ -16.1% (1.19x) | 1.0s | 910.2s (15.17 min) |

---

## Detailed Configuration Breakdown

### Configuration 1: `config_1_base_sla`

* **Description**: Base workflow (h3-singularity-SLA-API.json) as is: UNET -> TurboLoRA -> ComfyKitchen/SageAttention -> H3SLAAttention -> MiniMaxH3SigmaShift -> BasicGuider (Baseline).
* **Workflow Template**: [`config_1_base_sla.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/workflows/config_1_base_sla.json)
* **Output Folder**: [`config_1_base_sla`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_1_base_sla)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_1_base_sla/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_1_base_sla/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_1_base_sla/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1360 | 10s | 364.30s | 6.07 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_1_base_sla/part_1.mp4) |
| Part 2 | Seq 2 | 1361 | 10s | 346.38s | 5.77 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_1_base_sla/part_2.mp4) |
| Part 3 | Seq 3 | 1362 | 11s | 373.37s | 6.22 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_1_base_sla/part_3.mp4) |

### Configuration 2: `config_2_add_easy_cache`

* **Description**: Base workflow + EasyCache: Inserted EasyCache (Node 160) between MiniMaxH3SigmaShift (Node 154) and BasicGuider (Node 126).
* **Workflow Template**: [`config_2_add_easy_cache.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/workflows/config_2_add_easy_cache.json)
* **Output Folder**: [`config_2_add_easy_cache`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_2_add_easy_cache)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_2_add_easy_cache/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_2_add_easy_cache/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_2_add_easy_cache/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1360 | 10s | 331.25s | 5.52 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_2_add_easy_cache/part_1.mp4) |
| Part 2 | Seq 2 | 1361 | 10s | 337.24s | 5.62 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_2_add_easy_cache/part_2.mp4) |
| Part 3 | Seq 3 | 1362 | 11s | 373.39s | 6.22 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_2_add_easy_cache/part_3.mp4) |

### Configuration 3: `config_3_add_sol_attn`

* **Description**: Base workflow + Patch Sol-Attn: Inserted SolAttnPatch (Node 161) between MiniMaxH3SigmaShift (Node 154) and BasicGuider (Node 126).
* **Workflow Template**: [`config_3_add_sol_attn.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/workflows/config_3_add_sol_attn.json)
* **Output Folder**: [`config_3_add_sol_attn`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_3_add_sol_attn)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_3_add_sol_attn/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_3_add_sol_attn/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_3_add_sol_attn/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1360 | 10s | 307.10s | 5.12 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_3_add_sol_attn/part_1.mp4) |
| Part 2 | Seq 2 | 1361 | 10s | 292.21s | 4.87 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_3_add_sol_attn/part_2.mp4) |
| Part 3 | Seq 3 | 1362 | 11s | 328.14s | 5.47 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_3_add_sol_attn/part_3.mp4) |

### Configuration 4: `config_4_add_easy_cache_and_sol_attn`

* **Description**: Base workflow + both Patch Sol-Attn & EasyCache: MiniMaxH3SigmaShift (Node 154) -> SolAttnPatch (Node 161) -> EasyCache (Node 160) -> BasicGuider (Node 126).
* **Workflow Template**: [`config_4_add_easy_cache_and_sol_attn.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/workflows/config_4_add_easy_cache_and_sol_attn.json)
* **Output Folder**: [`config_4_add_easy_cache_and_sol_attn`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_4_add_easy_cache_and_sol_attn)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_4_add_easy_cache_and_sol_attn/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_4_add_easy_cache_and_sol_attn/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_4_add_easy_cache_and_sol_attn/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1360 | 10s | 292.05s | 4.87 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_4_add_easy_cache_and_sol_attn/part_1.mp4) |
| Part 2 | Seq 2 | 1361 | 10s | 292.01s | 4.87 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_4_add_easy_cache_and_sol_attn/part_2.mp4) |
| Part 3 | Seq 3 | 1362 | 11s | 325.13s | 5.42 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_4_add_easy_cache_and_sol_attn/part_3.mp4) |

---

## Verification & Manual Review Instructions

1. **Stitched Videos for Direct Quality Inspection**:
   * Config 1 (Base SLA): [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_1_base_sla/stitched_video.mp4)
   * Config 2 (+ EasyCache): [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_2_add_easy_cache/stitched_video.mp4)
   * Config 3 (+ Sol-Attn): [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_3_add_sol_attn/stitched_video.mp4)
   * Config 4 (+ Both): [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_sla_benchmark/config_4_add_easy_cache_and_sol_attn/stitched_video.mp4)

2. **Observations & Findings**:
   * Compare temporal consistency, prompt adherence, visual artifacts, motion fluidity, and audio sync across all 4 stitched outputs.
