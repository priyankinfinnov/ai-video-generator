# Storage Expansion Guide

Hardware analysis and storage upgrade specifications based on system telemetry and CPU-Z report (`E:\cpuz-report`).

---

## 1. Current System Hardware Profile

* **Motherboard:** **Gigabyte Z790 UD AC** (Intel Z790 Chipset, Socket LGA1700)
* **Current Storage:** **1x 1 TB Kingston NVMe SSD** (`KINGSTON SNV2S1000G`, PCIe 4.0 x4)
* **Graphics Card:** NVIDIA GeForce RTX 4090 (24 GB GDDR6X)
* **RAM:** 32 GB (2x 16 GB DDR5 ADATA @ 5200 MHz — 2 of 4 slots used, 2 free slots)

---

## 2. Storage Expansion Capability (No Drive Replacement Needed)

You do **not** need to replace, clone, or discard your current 1 TB Kingston drive. The motherboard provides ample free expansion slots to add secondary and tertiary storage drives:

| Storage Interface | Total Available on Board | Currently In Use | Free Slots Available |
| :--- | :--- | :--- | :--- |
| **M.2 NVMe SSD Slots** | 3 slots (PCIe 4.0 x4) | 1 slot (`KINGSTON SNV2S1000G`) | **2 empty slots** |
| **SATA 6Gb/s Ports** | 6 ports | 0 ports | **6 free ports** |

---

## 3. Recommended Drive Specifications & Purchase Options

### Option A: M.2 NVMe SSD (High Performance — AI Models & Video Editing)
*Recommended for hosting local AI weights (MiniMax, ComfyUI, Whisper, LLMs), video caches, and active projects.*

* **Form Factor:** **M.2 2280** (22mm wide x 80mm long).
* **Interface / Protocol:** **PCIe 4.0 x4 NVMe** (PCIe Gen 4, M-Key).
* **Recommended Capacity:** 2 TB or 4 TB.
* **Key Specifications to Look For:**
  * **TLC NAND Flash** (superior write durability over QLC).
  * **Onboard DRAM Cache** (prevents thermal/write throttling during multi-gigabyte file writes).
  * **Heatsink Clearance:** Choose a bare drive or a model with a flat/low-profile heat spreader. Avoid extra-thick aftermarket heatsinks to prevent clearance conflict with the RTX 4090.
* **Top Recommended Models:**
  * **Western Digital Black SN850X** (7,300 MB/s read, top tier reliability)
  * **Samsung 990 Pro** / **Samsung 980 Pro**
  * **Crucial T500**
  * **Kingston KC3000**

---

### Option B: 3.5" SATA Mechanical Hard Drive (Mass Capacity — Video Archives)
*Recommended for cheap long-term archiving of completed video renders, b-roll, and raw footage.*

* **Form Factor:** **3.5-inch Internal SATA HDD**.
* **Interface:** **SATA III (6.0 Gb/s)**.
* **Recommended Capacity:** 4 TB, 8 TB, 12 TB, or 16 TB.
* **Key Specifications to Look For:**
  * **Rotational Speed:** **7200 RPM** (sustained throughput ~200–260 MB/s).
  * **Recording Technology:** **CMR** (Conventional Magnetic Recording). *Avoid SMR (Shingled Magnetic Recording)*.
  * **Buffer / Cache:** 256 MB or higher.
* **Required Hardware & Cables:**
  * 1x SATA III data cable (connects drive to one of the 6 motherboard SATA ports).
  * 1x SATA power connector from the PC power supply unit (PSU).
  * 3.5" drive bay tray/screws in the computer case.
* **Top Recommended Models:**
  * **Seagate IronWolf** or **Seagate Exos** (Enterprise-grade, CMR)
  * **Western Digital Red Plus** or **WD Black**

---

## 4. Summary Matrix

| Drive Type | Free Slots | Typical Speed | Best Use Case |
| :--- | :--- | :--- | :--- |
| **M.2 NVMe SSD** | **2 free slots** | ~5,000 – 7,300 MB/s | AI generation, video render staging, database storage |
| **3.5" SATA HDD** | **6 free ports** | ~180 – 260 MB/s | Long-term media archive, finished video repository |

---

## 5. Post-Installation Setup in Windows

1. Shut down PC and ensure power is off.
2. Insert new M.2 NVMe SSD into an empty M.2 slot and fasten the standoff screw (or connect the SATA data + power cable for an HDD).
3. Power on Windows.
4. Press `Win + X` and select **Disk Management** (or run `diskmgmt.msc`).
5. Initialize the new disk as **GPT** (GUID Partition Table).
6. Right-click the unallocated space, select **New Simple Volume**, format as **NTFS**, and assign a drive letter (e.g., `D:` or `F:`).
