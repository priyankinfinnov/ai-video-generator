# Working with Docker Guidelines

## 1. Build & Performance Optimization
- **Enable BuildKit Caching**: Always enable Docker BuildKit caching (`DOCKER_BUILDKIT=1`) for image builds to maximize build cache reuse and speed up execution.
- **Build Speed Optimizations**: Continuously analyze and implement build optimizations (e.g., proper layer caching, multi-stage builds, minimal base images).
- **Research Optimizations for New Models**: Search online for performance optimization techniques specific to newly released AI models, as standard documentation or training data may not contain the latest GPU/Docker runtime tunings.
- **Performance Benchmarking**: Create, maintain, and reuse performance benchmarks for model containers. Record and update benchmark summaries in the relevant directory markdown documentation.

## 2. Environment Reproducibility & Portability
- **Keep Configurations Synced**: Whenever adding dependencies, updating environments, or debugging container issues, update the `Dockerfile` and `docker-compose.yml` accordingly to guarantee reproducibility across different host machines.
- **Portable File Paths & Volume Mounts**: Maintain consistent, relative, and portable path configurations across containers and host mounts.

## 3. Runtime Monitoring & Debugging
- **Container Log Verification**: Always inspect container logs (`docker logs`) to verify successful build and execution. If a container crashes, debug and resolve root causes until full operational stability is achieved.
- **ComfyUI Workflow Testing**: When running ComfyUI within Docker, validate workflows (used in application code or documented in markdown files) by monitoring execution logs and addressing any workflow errors.
- **Efficient Generation Polling**: Video and audio AI generations take significant processing time. Wait in intervals of 30–60 seconds rather than rapidly checking logs continuously to prevent unnecessary token consumption and resource waste.