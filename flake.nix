{
  description = "Astra 盛星大富翁 — dev environment";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs { inherit system; };

        # Matches the Dockerfile base image (node:22-slim).
        nodejs = pkgs.nodejs_22;

        # tools/blender/trace_logo.py needs Pillow + numpy.
        python = pkgs.python3.withPackages (ps: [ ps.pillow ps.numpy ]);

        baseInputs = [
          nodejs
          pkgs.pnpm_10
          pkgs.just
          python
        ];
      in
      {
        devShells = {
          default = pkgs.mkShell {
            packages = baseInputs;
          };

          # Blender is a large closure; only pull it in for `just models`.
          models = pkgs.mkShell {
            packages = baseInputs ++ [ pkgs.blender ];
          };
        };

        formatter = pkgs.nixpkgs-fmt;
      });
}
