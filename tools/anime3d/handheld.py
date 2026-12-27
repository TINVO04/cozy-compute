"""Bake left-arm poses for the wardrobe, using the same bodies and solver as motion.py."""
from pathlib import Path

import numpy as np

from motion import IDENTITY, PARENT, Rig, between, inv, mul, palm, turn_about, write


def fingers(at, centre, radius):
    """Bend each phalanx around a cylinder in the palm, leaving room for the finger pad."""
    out = {}
    for finger in ('Index', 'Middle', 'Ring', 'Little'):
        keys = ['left' + finger + part for part in ('Proximal', 'Intermediate', 'Distal')]
        a, b, c = (at[k] - at['leftHand'] for k in keys)
        here = a[:2] - centre[:2]
        before = IDENTITY
        for key, bone in zip(keys, (b - a, c - b, c - b)):
            r = np.linalg.norm(here)
            # A long first phalanx must pass outside the handle, not through its centre.
            aim = max(radius, np.linalg.norm(bone) * .72)
            cosine = (r*r + aim*aim - bone @ bone) / (2*r*aim)
            angle = np.arctan2(here[1], here[0]) - np.arccos(np.clip(cosine, -1, 1))
            there = aim * np.array([np.cos(angle), np.sin(angle)])
            rotation = between(bone, np.append(there - here, 0))
            out[key] = mul(inv(before), rotation)
            before, here = rotation, there
    return out


def pose(rig, style):
    at = rig.at
    q = {b: IDENTITY for b in PARENT}
    mid = palm(at, 'left')
    size = mid[0] / .058
    reach = np.linalg.norm(at['leftHand'] - at['leftUpperArm'])
    target, thumb, forward = (.34, -.54, .42), (0, 1, 0), (-.12, 0, 1)
    yaw = 0
    if style == 'handle':
        target, thumb, forward = (.51, -.83, .055), (-.23, 0, 1), (0, -1, 0)
        yaw = np.pi/2 - np.arctan(.23)  # Run front to back, clear of the thigh and skirt.
    elif style == 'raised':
        # Seated on the floor: lift the loop with palm down so luggage stays above ground.
        target, thumb, forward = (.59, -.025, .56), (-1, 0, .3), (.3, 0, 1)
        yaw = np.arctan(.3)
    elif style == 'cup':
        target, forward = (.26, -.47, .46), (-.43, 0, 1)
        mid = np.array([.068 * size, -.052, 0])
    elif style == 'ball':
        target, thumb, forward = (.21, -.58, .47), (1, 0, .26), (-.26, 0, 1)
        mid = np.array([.069 * size, -.13, 0])

    rig.reach(q, np.zeros(3), 'left', at['leftUpperArm'] + reach * np.array(target),
              [.38, -.55, -1], thumb, forward, True)
    if style == 'ball':
        # Palm up: spread the fingers and cradle the underside instead of making a fist.
        for i, finger in enumerate(('Index', 'Middle', 'Ring', 'Little')):
            for part, bend in zip(('Proximal', 'Intermediate', 'Distal'), (.22, .24, .16)):
                spread = (i - 1.5) * .13 if part == 'Proximal' else 0
                q['left' + finger + part] = mul(turn_about('y', spread), turn_about('z', -bend))
    else:
        q.update(fingers(at, mid, .055 if style == 'cup' else .019 * size))
    # The thumb closes from the other side. A wide cup needs a much more open first joint.
    directions = {
        'cup': ((.25, -.93, .28), (.38, -.92, .03), (.83, -.54, -.14)),
        'ball': ((.55, -.25, .8), (.76, -.38, .51), (.8, -.5, .25)),
    }.get(style, ((.5, -.5, .55), (.55, -.75, -.25), (1, .05, -.4)))
    a, b, c = (at['leftThumb' + p] for p in ('Metacarpal', 'Proximal', 'Distal'))
    before = IDENTITY
    for part, bone, direction in zip(('Metacarpal', 'Proximal', 'Distal'), (b-a, c-b, c-b), directions):
        rotation = between(bone, np.array(direction))
        q['leftThumb' + part] = mul(inv(before), rotation)
        before = rotation

    # VRM 0 faces -Z. Arm and wrist are model-space, the elbow and digits parent-local.
    world, _ = rig.world(q, np.zeros(3))
    flip = turn_about('y', np.pi)
    wrist = mul(world['leftHand'], flip)
    local = lambda v: np.round(v * [-1, 1, -1, 1], 6).tolist()
    arm = dict(upper=mul(world['leftUpperArm'], flip).round(6).tolist(),
               lower=local(q['leftLowerArm']), wrist=wrist.round(6).tolist(),
               rotation=mul(inv(wrist), turn_about('y', yaw)).round(6).tolist())
    if style == 'raised':
        return arm
    if style == 'handle':
        arm['raised'] = pose(rig, 'raised')
    return dict(**arm, centre=(mid * [-1, 1, -1]).round(6).tolist(),
                fingers={k: local(q[k]) for k in PARENT if k.startswith('left') and
                         k.endswith(('Metacarpal', 'Proximal', 'Intermediate', 'Distal'))})


if __name__ == '__main__':
    web = Path(__file__).resolve().parents[2] / 'apps/web'
    poses = {}
    for build in ('nu', 'nam'):
        rig = Rig(web / f'public/anime3d/than-{build}.vrm')
        poses[build] = {style: pose(rig, style) for style in ('cup', 'stem', 'handle', 'ball')}
    write(web / 'src/art/handheld.json', poses)
