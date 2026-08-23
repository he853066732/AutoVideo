import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = ROOT / "data" / "animal-vision" / "resnet18" / "resnet18-f37072fd.pth"

import torch
from PIL import Image
from torchvision.models import ResNet18_Weights, resnet18

WEIGHTS = ResNet18_Weights.DEFAULT
CAT_BREEDS = {"tabby", "tiger cat", "Persian cat", "Siamese cat", "Egyptian cat"}


def load_model():
    if not MODEL_PATH.is_file():
        raise SystemExit("local ResNet18 model is missing; run scripts/setup-animal-vision.ps1")
    model = resnet18(weights=None)
    model.load_state_dict(torch.load(MODEL_PATH, map_location="cpu", weights_only=True))
    model.eval()
    return model


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("provide at least one preview image")
    model = load_model()
    preprocess = WEIGHTS.transforms()
    categories = WEIGHTS.meta["categories"]
    cat_indices = [index for index, category in enumerate(categories) if category in CAT_BREEDS]
    verdicts = []
    for image_path in sys.argv[1:]:
        image = Image.open(image_path).convert("RGB")
        with torch.inference_mode():
            probabilities = torch.softmax(model(preprocess(image).unsqueeze(0))[0], dim=0)
        cat_score = float(probabilities[cat_indices].sum().item())
        verdicts.append({
            "realCatScore": cat_score,
            "animationScore": 1.0 - cat_score,
        })
    print(json.dumps(verdicts))


if __name__ == "__main__":
    main()
