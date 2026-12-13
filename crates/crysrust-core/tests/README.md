# Diffraction validation

Run `cargo test -p crysrust-core` from the repository root. The numerical reference values are checked into [diffraction.rs](diffraction.rs), so the tests run offline. Gemmi is only used to independently reproduce the reference values.

## Reference calculations

The silicon and α-quartz samples come from [samples.rs](../src/samples.rs). [mono.cif](mono.cif) is a synthetic monoclinic P 21/c structure with a partially occupied Si site, a non-diagonal displacement tensor and an isotropic oxygen site.

With Gemmi 0.7.5 installed, the following Python reproduces the independent IT92 checks from the repository root.

```python
import math
from pathlib import Path
import gemmi

core = Path("crates/crysrust-core")
samples = (core / "src/samples.rs").read_text(encoding="utf-8")
for name, reflections in [
    ("SILICON", [(1,1,1), (2,2,0), (3,1,1), (4,0,0)]),
    ("QUARTZ", [(1,0,1), (2,1,1)]),
    ("mono", [(1,2,3), (2,-1,1), (3,2,-2), (0,1,0)]),
]:
    if name == "mono":
        text = (core / "tests/mono.cif").read_text()
    else:
        text = samples.split(f'const {name}_CIF: &str = r#"')[1].split('"#;')[0]
    st = gemmi.make_small_structure_from_block(gemmi.cif.read_string(text).sole_block())
    st.change_occupancies_to_crystallographic()
    calc = gemmi.StructureFactorCalculatorX(st.cell)
    for hkl, mult in zip(reflections, [8, 12, 24, 6]):
        d = st.cell.calculate_d(hkl)
        f2 = abs(calc.calculate_sf_from_small_structure(st, hkl))**2
        print(name, hkl, d, f2)
        if name == "SILICON":
            theta = math.asin(1.540598 / (2*d))
            intensity = mult*f2*(1+math.cos(2*theta)**2)/(math.sin(theta)**2*math.cos(theta))
            if hkl == (1,1,1):
                reference = intensity
            print(math.degrees(2*theta), 100*intensity/reference)
```

- Silicon uses Cu Kα1 only, a random powder, and zero monochromator angle. The peak table is checked within 0.000001° in 2θ and 0.001 on the 0–100 integrated intensity scale. Multiplicities and forbidden reflections are checked separately.
- The absolute tolerances on squared structure factors are 0.01 for silicon and 0.002 for the oblique structures. The d-spacing tolerance is 0.00000001 Å. These are numerical regression tolerances, not experimental accuracy estimates.
- The displacement convention follows the [IUCr coreCIF definition](https://www.iucr.org/__data/iucr/cifdic_html/3/CORE_DIC/Iatom_site_aniso.U_11.html). Internally Uij and the supported CMTX UANI cards use 11, 22, 33, 12, 13, 23 order. B values are divided by 8π². Missing off-diagonal columns imply zero. A supplied incomplete numeric tensor raises an error.
- Laue tests use a 2.5 Å cubic cell, incident beam along +z and outgoing rays (4/5, 0, ±3/5). The exact intersection with a detector 30 mm away is (40, 0) mm. Tests cover wavelength, angle, a 90° spin, detector clipping and harmonic grouping. These geometry checks do not calibrate absolute intensities or detector response.
- Extremely large calculations return a diagnostic above three million candidate Miller indices or one million powder grid intervals. The output still filters weak peaks and spots by relative intensity.
