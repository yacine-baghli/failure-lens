# Failure Lens

Find where a robot policy breaks, replay the reward it earned, and test a better success check.

Built from scratch for Google DeepMind × Cerebral Valley, Build the future with the Gemini API. Development started 31 December 2026 UTC.

## Method

Two reward-blind Gemini reads of the rollout separate observable evidence from the policy's payoff. A second stage groups failures and builds verifiable interventions. We compare against a frozen, human-verified [RoboRewardBench](https://huggingface.co/datasets/teetone/RoboReward) sample. See the [decision log](docs/decisions.md).
