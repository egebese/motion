# Motion Ground · licenses and credits

These notices cover the library, public demos and separate research kit. They apply to the parts you receive. **Neither the npm package nor the Rust crate contains the example models or walking data.** The crate ships source; npm includes WebAssembly. The npm package installs Three.js as a dependency, not as vendored code. The site serves local Three.js modules.

**Motion Ground and GAUGE.** Copyright (c) 2026 Motion contributors. The project's MIT license (`LICENSE`; text below) covers its original code and documentation, including the GAUGE mannequin source, native demo characters and movement programs. The GAUGE rig, authored takes, renders and Caution bakes come from that project, not from the external characters or measured data. The kit's Motion Stride 0.1.0 and archived Motion Ground RC1–RC7 npm packages carry their own copies of the Motion MIT notice. Keep the runtime notices below with their applicable binaries, including the archived Wasm controls.

## Models and downloaded examples

| Example | Source and terms |
| --- | --- |
| Hiker · `people/hiker.glb` | tevy.dev, [Hiker v1 LOD0](https://tevy.dev/models/hiker), [original binary](https://tevy.dev/models/hiker/v1/lod0.glb) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Unmodified, SHA-256 `b9501891adfc528f7c5d33271a71b4cdb183371b30353892eb239ceb0e3d33fd`. |
| Casual Walker · `people/casual.glb` | tevy.dev, [Casual Walker v1 LOD0](https://tevy.dev/models/casual-walker), [original binary](https://tevy.dev/models/casual-walker/v1/lod0.glb) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Unmodified, SHA-256 `60f7fec2c35fc46b848d99da4c67f43213eea6d8464aa05ac683ffacf2a576d7`. |
| Knight · `knight.glb` / `travel-knight.glb` | Kay Lousberg, [KayKit – Character Pack: Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/tree/672074b73ba276876a19e8816ecdc5241817ab47), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). |
| Astronaut · `astronaut.glb` / `travel.glb` | Vuena, [Free Low-Poly Characters, blocky_07_astronaut](https://github.com/Vuena/free-low-poly-characters-cc0/tree/2c7dcbfcbbc7ebd977e2713c8effc4a635acd363), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). |
| Walker · `walker.glb` / `travel-walker.glb` | **Cesium Man, © 2017 Cesium**, [Khronos source](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/CesiumMan), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Public beta adaptation: original images and textures removed, solid material substituted. |

**Changes by Motion contributors.** Knight and Astronaut field files are renamed originals. The `travel*.glb` examples repeat and resample a walk, add an animated parent and replace the clip list with acceleration, braking and turning. Repaired exports can change pose and travel tracks, keep only the selected clip, and repack nodes and materials. The original studies used the textured Cesium Man; the public beta Walker is not the original file.

**Sharing a Walker download?** Include the Cesium credit, source, license link and applicable changes above; identify any further edits. The [original logo notice](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/6927e3f720516e33929f0361d564a2c075f4b3d2/LICENSES/LicenseRef-LegalMark-Cesium.txt) (© 2015 Cesium) points to [Analytical Graphics, Inc. (AGI) trademark terms](https://github.com/AnalyticalGraphicsInc/cesium/wiki/CesiumTrademark.pdf). The logo is omitted from the public beta adaptation. No trademark rights or endorsement are implied. Repair does not change rights in your own imports; carry their credits and licenses separately.

**Other controls.** The kit's `research/ground-air/player.glb` is the unchanged [Godot Platformer 3D player](https://github.com/godotengine/godot-demo-projects/blob/64e8cd6dd1495acf1dfa1461d632b9b18abeab0e/3d/platformer/player/player.glb). Keep its [MIT notice](https://github.com/godotengine/godot-demo-projects/blob/64e8cd6dd1495acf1dfa1461d632b9b18abeab0e/LICENSE.md) (`LICENSE.godot` beside the file). The Quaternius comparisons report measurements on the [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary) Standard ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)); its GLB is not included.

## Measured walking data · research kit

**External validation (measurements only).** [100STYLE](https://zenodo.org/records/8127870), Ian Mason, Sebastian Starke and Taku Komura, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); [100 Avatars](https://github.com/PolygonalMind/100Avatars), Polygonal Mind, CC0. Five-second excerpts and lower-body transfers were evaluated locally. The kit includes source records, identifiers, timing intervals and derived error statistics, not those meshes, source captures or transferred animations. The Hiker auto-repair example is a modified animation on tevy.dev's CC0 model credited above.

Claudiane Fukuchi, Reginaldo Fukuchi and Marcos Duarte, [*A public data set of overground and treadmill walking kinematics and kinetics of healthy individuals*](https://doi.org/10.6084/m9.figshare.5722711.v6), Figshare, version 6. [Versioned rights record](https://api.datacite.org/dois/10.6084/m9.figshare.5722711.v6) · [Methods paper, PeerJ 6:e4640 (2018)](https://doi.org/10.7717/peerj.4640).

The WBDS numerical subsets in `research/ground-force/` (`samples`, `replication`, `holdout`, `final`, `fast`, `transfer` and `pivot` JSON) and derivatives of those data are shared under **[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)**. Motion contributors selected trials, time windows and columns, translated, quantized and delta-encoded marker coordinates, thresholded vertical forces into intervals, and computed statistics and synthetic path tests. These are not new recordings. Retain the data credit, source, license and change history when sharing; mark further changes. For both CC BY sources see the [warranty disclaimer and liability limits](https://creativecommons.org/licenses/by/4.0/legalcode.en#s5).

## Editor projects · research kit

The Unity prefab and animation and the Unreal Level Sequences are worked examples from the project's synthetic fixture. No editor, engine, SDK or license to those products is supplied. Use separately licensed installations under the [Unity Editor terms](https://unity.com/legal/editor-terms-of-service/software) and [Unreal Engine EULA](https://www.unrealengine.com/en-US/eula/unreal). [Blender's GPL](https://docs.blender.org/manual/en/latest/getting_started/about/license.html) does not cover artwork just because it was created in Blender. For add-ons using its Python API, see [Blender's licensing guidance](https://code.blender.org/2019/06/blender-is-free-software/) before distributing a combined work.

The kit includes `integrations/blender/ground/GPL-3.0.txt` for reference when combining the Blender scripts with Blender. It does not replace the standalone library's MIT license.

The Motion Ground Unreal example uses Unreal® Engine. Unreal® is a trademark or registered trademark of Epic Games, Inc. in the United States of America and elsewhere.

Unreal® Engine, Copyright 1998 – 2026, Epic Games, Inc. All rights reserved.

## Software notices

The following credits share the MIT permission and warranty text below. Additional terms for specific portions follow it.

- [Three.js 0.187.0 and add-ons](https://github.com/mrdoob/three.js/blob/r187/LICENSE): Copyright © 2010-2026 three.js authors. Three.js core credits [Paper.js](https://github.com/paperjs/paper.js/blob/develop/LICENSE.txt) path routines, Copyright (c) 2011 - 2026, Jürg Lehni & Jonathan Puckey. All rights reserved. [gl-matrix](https://github.com/toji/gl-matrix/blob/master/LICENSE.md): Copyright (c) 2015-2025, Brandon Jones, Colin MacKenzie IV.
- [Emscripten](https://github.com/emscripten-core/emscripten/blob/main/LICENSE) runtime glue in the site's Basis transcoder: Copyright (c) 2010-2014 Emscripten authors, see [AUTHORS](https://github.com/emscripten-core/emscripten/blob/main/AUTHORS) file.
- [meshoptimizer](https://github.com/zeux/meshoptimizer/blob/master/LICENSE.md): Copyright (C) 2016-2026 Arseny Kapoulkine.
- [ktx-parse](https://github.com/donmccurdy/ktx-parse/blob/main/LICENSE) and [zstddec](https://github.com/donmccurdy/zstddec/blob/main/LICENSE): Copyright (c) 2020 Don McCurdy.
- Godot demo player: Copyright (c) 2014-present Godot Engine contributors. Copyright (c) 2007-2014 Juan Linietsky, Ariel Manzur.
- [Rust 1.99.0 standard library](https://github.com/rust-lang/rust/blob/b940084d7eb6a299eb4bfeb8e34901bc051e7ac4/LICENSE-MIT): Copyright (c) The Rust Project Contributors. [Runtime dependencies](https://github.com/rust-lang/rust/blob/b940084d7eb6a299eb4bfeb8e34901bc051e7ac4/library/Cargo.lock) vary by target. [dlmalloc 0.2.14](https://docs.rs/crate/dlmalloc/0.2.14/source/LICENSE-MIT) (Wasm), cfg-if, backtrace and rustc-demangle: Copyright (c) 2014 Alex Crichton. libc: Copyright (c) The Rust Project Developers. hashbrown: Copyright (c) 2016 Amanieu d'Antras.
- Native backtrace dependencies: addr2line, Copyright (c) 2016-2018 The gimli Developers; gimli, Copyright (c) 2015 The Rust Project Developers; object, Copyright (c) 2015 The Gimli Developers; memchr, Copyright (c) 2015 Andrew Gallant; adler2; [miniz_oxide](https://docs.rs/crate/miniz_oxide/0.9.1/source/LICENSE-MIT.md), Copyright 2013-2014 RAD Game Tools and Valve Software, Copyright 2010-2014 Rich Geldreich and Tenacious Software LLC, Copyright (c) 2017 Frommi, Copyright (c) 2017-2024 oyvindln.
- [Rust compiler builtins](https://github.com/rust-lang/rust/blob/b940084d7eb6a299eb4bfeb8e34901bc051e7ac4/library/compiler-builtins/LICENSE.txt): compiler-rt portions Copyright (c) 2009-2016 by the contributors listed in [CREDITS.TXT](https://github.com/llvm/llvm-project/blob/main/compiler-rt/CREDITS.TXT). Embedded object code also subject to Apache 2.0 with the [LLVM exception](https://github.com/llvm/llvm-project/blob/main/llvm/LICENSE.TXT). [libm](https://github.com/rust-lang/rust/blob/b940084d7eb6a299eb4bfeb8e34901bc051e7ac4/library/compiler-builtins/libm/LICENSE.txt): Copyright (c) 2018 Jorge Aparicio. musl: Copyright © 2005-2020 Rich Felker, et al. CORE-MATH hypot: Copyright (c) 2022 Alexei Sibidanov.

### MIT license

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### Math routines in Rust libm

Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.

Developed at SunSoft, a Sun Microsystems, Inc. business.
Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved.

Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.

Developed at SunPro, a Sun Microsystems, Inc. business.
Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved.

### Additional license texts

[Rust core Unicode data](https://github.com/rust-lang/rust/blob/b940084d7eb6a299eb4bfeb8e34901bc051e7ac4/LICENSES/Unicode-3.0.txt), where linked:

<details>
<summary>Unicode License v3</summary>

```text
UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 1991-2024 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.
```

</details>

Three.js core includes [Earcut 3.0.2](https://github.com/mapbox/earcut/tree/v3.0.2) and credits the [Geometric Tools ray–segment routine](https://github.com/pmjoniak/GeometricTools/blob/master/GTEngine/Include/Mathematics/GteDistRaySegment.h), David Eberly, Geometric Tools, Redmond WA 98052, Copyright (c) 1998-2018.

<details>
<summary>Earcut · ISC license</summary>

```text
ISC License

Copyright (c) 2024, Mapbox

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

</details>

<details>
<summary>Geometric Tools · Boost Software License 1.0</summary>

```text
Boost Software License - Version 1.0 - August 17th, 2003

Permission is hereby granted, free of charge, to any person or organization
obtaining a copy of the software and accompanying documentation covered by
this license (the "Software") to use, reproduce, display, distribute,
execute, and transmit the Software, and to prepare derivative works of the
Software, and to permit third-parties to whom the Software is furnished to
do so, all subject to the following:

The copyright notices in the Software and this entire statement, including
the above license grant, this restriction and the following disclaimer,
must be included in all copies of the Software, in whole or in part, and
all derivative works of the Software, unless such copies or derivative
works are solely in the form of machine-executable object code generated by
a source language processor.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE, TITLE AND NON-INFRINGEMENT. IN NO EVENT
SHALL THE COPYRIGHT HOLDERS OR ANYONE DISTRIBUTING THE SOFTWARE BE LIABLE
FOR ANY DAMAGES OR OTHER LIABILITY, WHETHER IN CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

</details>

<details>
<summary>Zstandard in zstddec · BSD License</summary>

```text
For Zstandard software

Copyright (c) 2016-present, Yann Collet, Facebook, Inc. All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

 * Redistributions of source code must retain the above copyright notice, this
 list of conditions and the following disclaimer.

 * Redistributions in binary form must reproduce the above copyright notice,
 this list of conditions and the following disclaimer in the documentation
 and/or other materials provided with the distribution.

 * Neither the name Facebook nor the names of its contributors may be used to
 endorse or promote products derived from this software without specific
 prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

</details>

The static site includes the [Basis Universal](https://github.com/BinomialLLC/basis_universal/blob/master/LICENSE) transcoder (JavaScript and WebAssembly) distributed with Three.js r187. Apache License, Version 2.0, reproduced below.

Three.js [RoomEnvironment](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/environments/RoomEnvironment.js) adapts the room layout from [model-viewer's EnvironmentScene](https://github.com/google/model-viewer/blob/master/packages/model-viewer/src/three-components/EnvironmentScene.ts). Copyright 2021 Google LLC. All Rights Reserved. Apache License, Version 2.0.

<details>
<summary>Apache License 2.0</summary>

```text

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```

</details>
