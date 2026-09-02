# ComfyUI MiniMax H3 Performance & Quality Benchmark Report

**Project ID**: 80  
**Persona ID**: 1 (2D Flat Vector)  
**Reference Image**: `storage/personas/1/1_character_sheet_with_bow_tie.jpg`  
**Date**: 2026-09-02T12:48:53.844Z  
**Total Configurations Tested**: 6  
**Total Video Clips Generated**: 36 clips  

---

## Executive Summary & Speed Comparison

| Config ID | Configuration Name | Total Video Gen Time | Avg Time / Clip | Speed vs Baseline | Stitching Time | Total Elapsed |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **1** | `config_1_remove_turbolora` | **1337.9s** (22.30 min) | 223.0s | 🐢 +0.1% (1.00x) | 1.7s | 1339.6s (22.33 min) |
| **2** | `config_2_remove_sage_attention` | **1421.8s** (23.70 min) | 237.0s | 🐢 +6.3% (0.94x) | 1.7s | 1423.5s (23.72 min) |
| **3** | `config_3_remove_sol_attn` | **1390.1s** (23.17 min) | 231.7s | 🐢 +4.0% (0.96x) | 1.7s | 1391.7s (23.20 min) |
| **4** | `config_4_remove_easy_cache` | **1815.7s** (30.26 min) | 302.6s | 🐢 +35.8% (0.74x) | 1.6s | 1817.3s (30.29 min) |
| **5** | `config_5_remove_sage_and_sol_attn` | **1568.7s** (26.15 min) | 261.5s | 🐢 +17.3% (0.85x) | 1.7s | 1570.4s (26.17 min) |
| **6** | `config_6_base_saved_workflow` | **1337.1s** (22.29 min) | 222.9s | **Baseline (100%)** | 1.6s | 1338.7s (22.31 min) |

---

## Detailed Configuration Breakdown

### Configuration 1: `config_1_remove_turbolora`

* **Description**: Removed MiniMaxH3TurboLoRA (Node 134). PathchSageAttentionKJ (Node 136) model connected directly to UNETLoader (Node 127).
* **Workflow Template**: [`config_1_remove_turbolora.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/workflows/config_1_remove_turbolora.json)
* **Output Folder**: [`config_1_remove_turbolora`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1046 | 9s | 265.44s | 4.42 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/part_1.mp4) |
| Part 2 | Seq 2 | 1047 | 8s | 198.76s | 3.31 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/part_2.mp4) |
| Part 3 | Seq 3 | 1048 | 10s | 237.85s | 3.96 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/part_3.mp4) |
| Part 4 | Seq 4 | 1049 | 9s | 229.17s | 3.82 min | [`part_4.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/part_4.mp4) |
| Part 5 | Seq 5 | 1050 | 8s | 201.83s | 3.36 min | [`part_5.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/part_5.mp4) |
| Part 6 | Seq 6 | 1051 | 9s | 204.85s | 3.41 min | [`part_6.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/part_6.mp4) |

### Configuration 2: `config_2_remove_sage_attention`

* **Description**: Removed PathchSageAttentionKJ (Node 136). SolAttnPatch (Node 137) model connected directly to MiniMaxH3TurboLoRA (Node 134).
* **Workflow Template**: [`config_2_remove_sage_attention.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/workflows/config_2_remove_sage_attention.json)
* **Output Folder**: [`config_2_remove_sage_attention`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1046 | 9s | 243.97s | 4.07 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/part_1.mp4) |
| Part 2 | Seq 2 | 1047 | 8s | 213.94s | 3.57 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/part_2.mp4) |
| Part 3 | Seq 3 | 1048 | 10s | 247.15s | 4.12 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/part_3.mp4) |
| Part 4 | Seq 4 | 1049 | 9s | 246.89s | 4.11 min | [`part_4.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/part_4.mp4) |
| Part 5 | Seq 5 | 1050 | 8s | 231.88s | 3.86 min | [`part_5.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/part_5.mp4) |
| Part 6 | Seq 6 | 1051 | 9s | 238.00s | 3.97 min | [`part_6.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/part_6.mp4) |

### Configuration 3: `config_3_remove_sol_attn`

* **Description**: Removed SolAttnPatch (Node 137). EasyCache (Node 138) model connected directly to PathchSageAttentionKJ (Node 136).
* **Workflow Template**: [`config_3_remove_sol_attn.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/workflows/config_3_remove_sol_attn.json)
* **Output Folder**: [`config_3_remove_sol_attn`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1046 | 9s | 246.97s | 4.12 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/part_1.mp4) |
| Part 2 | Seq 2 | 1047 | 8s | 213.93s | 3.57 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/part_2.mp4) |
| Part 3 | Seq 3 | 1048 | 10s | 243.92s | 4.07 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/part_3.mp4) |
| Part 4 | Seq 4 | 1049 | 9s | 231.98s | 3.87 min | [`part_4.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/part_4.mp4) |
| Part 5 | Seq 5 | 1050 | 8s | 216.96s | 3.62 min | [`part_5.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/part_5.mp4) |
| Part 6 | Seq 6 | 1051 | 9s | 236.29s | 3.94 min | [`part_6.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/part_6.mp4) |

### Configuration 4: `config_4_remove_easy_cache`

* **Description**: Removed EasyCache (Node 138). BasicScheduler (Node 124) and BasicGuider (Node 126) connected directly to SolAttnPatch (Node 137).
* **Workflow Template**: [`config_4_remove_easy_cache.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/workflows/config_4_remove_easy_cache.json)
* **Output Folder**: [`config_4_remove_easy_cache`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1046 | 9s | 310.07s | 5.17 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/part_1.mp4) |
| Part 2 | Seq 2 | 1047 | 8s | 267.94s | 4.47 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/part_2.mp4) |
| Part 3 | Seq 3 | 1048 | 10s | 334.21s | 5.57 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/part_3.mp4) |
| Part 4 | Seq 4 | 1049 | 9s | 313.22s | 5.22 min | [`part_4.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/part_4.mp4) |
| Part 5 | Seq 5 | 1050 | 8s | 274.10s | 4.57 min | [`part_5.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/part_5.mp4) |
| Part 6 | Seq 6 | 1051 | 9s | 316.16s | 5.27 min | [`part_6.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/part_6.mp4) |

### Configuration 5: `config_5_remove_sage_and_sol_attn`

* **Description**: Removed both PathchSageAttentionKJ (Node 136) AND SolAttnPatch (Node 137). EasyCache (Node 138) connected directly to MiniMaxH3TurboLoRA (Node 134).
* **Workflow Template**: [`config_5_remove_sage_and_sol_attn.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/workflows/config_5_remove_sage_and_sol_attn.json)
* **Output Folder**: [`config_5_remove_sage_and_sol_attn`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1046 | 9s | 280.05s | 4.67 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/part_1.mp4) |
| Part 2 | Seq 2 | 1047 | 8s | 222.86s | 3.71 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/part_2.mp4) |
| Part 3 | Seq 3 | 1048 | 10s | 304.11s | 5.07 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/part_3.mp4) |
| Part 4 | Seq 4 | 1049 | 9s | 258.92s | 4.32 min | [`part_4.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/part_4.mp4) |
| Part 5 | Seq 5 | 1050 | 8s | 243.90s | 4.06 min | [`part_5.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/part_5.mp4) |
| Part 6 | Seq 6 | 1051 | 9s | 258.88s | 4.31 min | [`part_6.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/part_6.mp4) |

### Configuration 6: `config_6_base_saved_workflow`

* **Description**: Saved default workflow (Baseline). All optimization patches active: UNET -> TurboLoRA -> SageAttention -> SolAttn -> EasyCache -> Sampler.
* **Workflow Template**: [`config_6_base_saved_workflow.json`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/workflows/config_6_base_saved_workflow.json)
* **Output Folder**: [`config_6_base_saved_workflow`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow)
* **Stitched Video Output**: [`stitched_video.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/stitched_video.mp4)
* **Stitched Video Only**: [`stitched_video_only.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/stitched_video_only.mp4)
* **Stitched Audio**: [`stitched_audio.mp3`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/stitched_audio.mp3)

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Part 1 | Seq 1 | 1046 | 9s | 222.84s | 3.71 min | [`part_1.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/part_1.mp4) |
| Part 2 | Seq 2 | 1047 | 8s | 210.80s | 3.51 min | [`part_2.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/part_2.mp4) |
| Part 3 | Seq 3 | 1048 | 10s | 234.85s | 3.91 min | [`part_3.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/part_3.mp4) |
| Part 4 | Seq 4 | 1049 | 9s | 237.91s | 3.97 min | [`part_4.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/part_4.mp4) |
| Part 5 | Seq 5 | 1050 | 8s | 207.84s | 3.46 min | [`part_5.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/part_5.mp4) |
| Part 6 | Seq 6 | 1051 | 9s | 222.87s | 3.71 min | [`part_6.mp4`](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/part_6.mp4) |

---

## Verification & Manual Review Instructions

1. **Stitched Videos for Direct Quality Inspection**:
   * Config 1: [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_1_remove_turbolora/stitched_video.mp4)
   * Config 2: [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_2_remove_sage_attention/stitched_video.mp4)
   * Config 3: [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_3_remove_sol_attn/stitched_video.mp4)
   * Config 4: [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_4_remove_easy_cache/stitched_video.mp4)
   * Config 5: [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_5_remove_sage_and_sol_attn/stitched_video.mp4)
   * Config 6 (Base): [stitched_video.mp4](file:///E:/Video creation/storage/benchmarks/minimax_h3_benchmark/config_6_base_saved_workflow/stitched_video.mp4)

2. **Observations & Findings**:
   * Compare temporal consistency, prompt adherence, visual artifacts, motion fluidity, and audio sync across all 6 stitched outputs.
