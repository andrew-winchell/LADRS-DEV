/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

define([
    "js/modules/mapConfiguration.js",
    "js/modules/layers.js",
    "esri/geometry/Point",
    "esri/geometry/Polyline",
    "esri/geometry/Multipoint",
    "esri/Graphic",
    "esri/geometry/geometryEngine"
], (mapConfiguration, layerConfiguration, Point, Polyline, Multipoint, Graphic, geometryEngine) => {

    // Pull variables from other modules as needed
    const mapView = mapConfiguration.mapView;
    const uamLyr = layerConfiguration.layers.uamLyr;

    function nextTableRow(vertice) {
        // Create a point object with the easting/northing to be able to grab the decimal lat/long
        let point = new Point({
            x: vertice[0],
            y: vertice[1],
            z: vertice[2],
            spatialReference: mapView.spatialReference
        });

        // Create the table row and cells
        let nextRow = $("#waypoint-table tbody")[0].insertRow(-1);
        let nextPoint = nextRow.insertCell(0);
        let nextX = nextRow.insertCell(1);
        let nextY = nextRow.insertCell(2);
        let nextZ = nextRow.insertCell(3);
        let nextFix = nextRow.insertCell(4);

        // Popuplate the table cells
        nextPoint.innerHTML = nextRow.rowIndex;
        nextX.innerHTML = point.longitude.toFixed(6);
        nextY.innerHTML = point.latitude.toFixed(6);
        nextZ.innerHTML = (point.z * 3.281).toFixed(0);
        nextFix.innerHTML = vertice[3];

        // Make the X/Y/Z cells editabled in case they need to move slightly and change altitude
        nextX.setAttribute("contentEditable", "true");
        nextY.setAttribute("contentEditable", "true");
        nextZ.setAttribute("contentEditable", "true");
    }

    function drawPrelimPath(points, lineColor, elevationProfile) {
        // Clear any existing graphics from the view
        mapView.graphics.removeAll();

        // Create a polyline geometry using the points array
        let polyline = new Polyline({
            hasZ: true,
            spatialReference: mapView.spatialReference,
            paths: points
        });

        // Create a new graphic in the view using the polyline geometry
        let graphic = new Graphic({
            geometry: polyline,
            symbol: {
                type: "simple-line",
                color: lineColor,
                width: "3",
                style: "short-dash"
            }
        });

        // Add the graphic to the view
        mapView.graphics.add(graphic);
        
        // Set the graphic as the line for the elevation profile
        elevationProfile.input = graphic;
    }

    function saveNewRoute(points, lineColor) {
        let addPoints = [];
        let path = [];
        let point_seq = 10;
        let route_name = $("#route-name")[0].value

        for (let p of points) {
            path.push([p[0], p[1], p[2]]);
        }

        let polyline = new Polyline({
            paths: [path],
            hasZ: true,
            spatialReference: mapView.spatialReference
        });

        // Calculate the distance of the route
        let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);

        // Loop through the line vertices and create new point graphics for each
        for (let p of points) {
            let point = new Point({
                x: p[0],
                y: p[1],
                z: p[2],
                spatialReference: { wkid: 3857 }
            });          

            let pointGraphic = new Graphic({
                geometry: point,
                attributes: {
                    "route_name": route_name,
                    "departing_fac": $("#route-dep")[0].value,
                    "arriving_fac": $("#route-arr")[0].value,
                    "display_color": lineColor,
                    "latitude": p[1],
                    "longitude": p[0],
                    "altitude": p[2],
                    "nav_id": p[3],
                    "distance": distance,
                    "point_seq": point_seq,
                    "unique_id": route_name + "_" + point_seq
                }
            });

            addPoints.push(pointGraphic);

            point_seq += 10;
        }

        // Send the collection of points as adds to the feature service
        const edits = {
            addFeatures: addPoints
        };

        // Send the edits to the server and then update the view
        uamLyr.applyEdits(edits)
            .then((r) => {
                console.log(r)
                let oid = r.addFeatureResults[0].objectId;

                // Add a unique value info for the new feature
                //updateRenderer(oid, true);

                // Start array of oid's to display
                let selectedArr = [oid];
                
                // Add any additional selected oid's to the array
                for (let i of $("#existing-routes")[0].selectedItems) {
                    selectedArr.push(i.value);
                }

                // Create the expression that has the oid's wrapped in quotes and joined by a comma
                let expression = "OBJECTID IN (" + selectedArr.map(oid => `'${oid}'`).join(",") + ")";
                uamLyr.definitionExpression = expression;

                // Delete the current list of existing routes
                $("#existing-routes").empty();
                // Repopulate existing routes list with new values after 1 second delay
                setTimeout(() => {
                    populateExistingRoutes();
                }, 1000);

                mapView.graphics.removeAll();

                $("#route-name")[0].value = "";
                $("#route-arr")[0].value = "";
                $("#route-dep")[0].value = "";
                
                // Close modal
                // Reset vertices, sketch, table
                $("#route-save-modal")[0].open = false;
                $("#waypoint-table tbody tr").remove();
                $("#waypoint-list").css("display", "none");
                $("#save")[0].disabled = true;
                $("#route-toolbar").css("display", "none");

                multipointVertices = [];

                pointGraphicsLyr.removeAll();

                pointSketchViewModel.cancel();

                routeBuffer.removeAll();
            });
    }

    function saveRouteEdits(points) {
        let addPoints = [];
        let updatePoints = [];
        let deletePoints = [];
        let routeName = $("#edit-route-name")[0].value;
        let depFac = $("#depart-fac")[0].value;
        let arrFac = $("#arrive-fac")[0].value;
        let displayColor = $("#display-color")[0].value;
        let point_seq = 10;

        let query = {
            where: `route_name = '${routeName}'`,
            outFields: ["*"],
            orderByFields: ["point_seq ASC"]
        }

        uamLyr.queryFeatures(query)
            .then((r) => {
                console.log(r);

                if (r.features.length < points.length) {
                    for (let i=0; i<r.features.length; i++) {
                        let path = [];
    
                        for (let p of points) {
                            path.push([p[0], p[1], p[2]]);
                        }
                
                        let polyline = new Polyline({
                            paths: [path],
                            hasZ: true,
                            spatialReference: { wkid: 4326 }
                        });
                
                        // Calculate the distance of the route
                        let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);
    
                        let point = new Point({
                            x: points[i][0],
                            y: points[i][1], 
                            z: points[i][2],
                            spatialReference: { wkid: 4326 }
                        });        

                        let pointGraphic = new Graphic({
                            geometry: point,
                            attributes: {
                                "OBJECTID": r.features[i].attributes.OBJECTID,
                                "route_name": routeName,
                                "departing_fac": depFac,
                                "arriving_fac": arrFac,
                                "display_color": displayColor,
                                "latitude": points[i][1],
                                "longitude": points[i][0],
                                "altitude": points[i][2] * 3.281,
                                "nav_id": points[i][3],
                                "distance": distance,
                                "point_seq": point_seq,
                                "unique_id": routeName + "_" + point_seq
                            }
                        });
                        updatePoints.push(pointGraphic);

                        point_seq += 10;
                    }

                    for (let i=r.features.length; i<points.length; i++) {
                        let path = [];
    
                        for (let p of points) {
                            path.push([p[0], p[1], p[2]]);
                        }
                
                        let polyline = new Polyline({
                            paths: [path],
                            hasZ: true,
                            spatialReference: { wkid: 4326 }
                        });
                
                        // Calculate the distance of the route
                        let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);
                        
                        let point = new Point({
                            x: points[i][0],
                            y: points[i][1], 
                            z: points[i][2],
                            spatialReference: { wkid: 4326 }
                        });        

                        let pointGraphic = new Graphic({
                            geometry: point,
                            attributes: {
                                "route_name": routeName,
                                "departing_fac": depFac,
                                "arriving_fac": arrFac,
                                "display_color": displayColor,
                                "latitude": points[i][1],
                                "longitude": points[i][0],
                                "altitude": points[i][2] * 3.281,
                                "nav_id": points[i][3],
                                "distance": distance,
                                "point_seq": point_seq,
                                "unique_id": routeName + "_" + point_seq
                            }
                        });
                        addPoints.push(pointGraphic);

                        point_seq += 10; 
                    }

                } else if (r.features.length > points.length) {
                    const difference = Math.abs(r.features.length - points.length);
                    for (let i=r.features.length-1; i>=r.features.length-difference; i--) {
                        let p = {
                            objectId: r.features[i].attributes.OBJECTID
                        };
                        deletePoints.push(p);
                    }

                    let path = [];

                    for (let p of points) {
                        path.push([p[0], p[1], p[2]]);
                    }
            
                    let polyline = new Polyline({
                        paths: [path],
                        hasZ: true,
                        spatialReference: { wkid: 4326 }
                    });
            
                    // Calculate the distance of the route
                    let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);

                    for (let i=0; i<points.length; i++) {
                        let point = new Point({
                            x: points[i][0],
                            y: points[i][1], 
                            z: points[i][2],
                            spatialReference: { wkid: 4326 }
                        });        

                        let pointGraphic = new Graphic({
                            geometry: point,
                            attributes: {
                                "OBJECTID": r.features[i].attributes.OBJECTID,
                                "route_name": routeName,
                                "departing_fac": depFac,
                                "arriving_fac": arrFac,
                                "display_color": displayColor,
                                "latitude": points[i][1],
                                "longitude": points[i][0],
                                "altitude": points[i][2] * 3.281,
                                "nav_id": points[i][3],
                                "distance": distance,
                                "point_seq": point_seq,
                                "unique_id": routeName + "_" + point_seq
                            }
                        });
                        updatePoints.push(pointGraphic);

                        point_seq += 10;
                    }
                } else if (r.features.length == points.length) {

                    let path = [];

                    for (let p of points) {
                        path.push([p[0], p[1], p[2]]);
                    }
            
                    let polyline = new Polyline({
                        paths: [path],
                        hasZ: true,
                        spatialReference: { wkid: 4326 }
                    });
            
                    // Calculate the distance of the route
                    let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);

                    for (let i=0; i<points.length; i++) {
                        let point = new Point({
                            x: points[i][0],
                            y: points[i][1], 
                            z: points[i][2],
                            spatialReference: { wkid: 4326 }
                        });        

                        let pointGraphic = new Graphic({
                            geometry: point,
                            attributes: {
                                "OBJECTID": r.features[i].attributes.OBJECTID,
                                "route_name": routeName,
                                "departing_fac": depFac,
                                "arriving_fac": arrFac,
                                "display_color": displayColor,
                                "latitude": points[i][1],
                                "longitude": points[i][0],
                                "altitude": points[i][2] * 3.281,
                                "nav_id": points[i][3],
                                "distance": distance,
                                "point_seq": point_seq,
                                "unique_id": routeName + "_" + point_seq
                            }
                        });
                        updatePoints.push(pointGraphic);

                        point_seq += 10;
                    }
                }

                let edits = {
                    addFeatures: addPoints,
                    updateFeatures: updatePoints,
                    deleteFeatures: deletePoints
                }

                uamLyr.applyEdits(edits)
                    .then((r) => {
                        console.log(r);
                    });
            });
    }

    function populateExistingRoutes() {
        const query = {
            where: "1=1",
            outFields: ["*"],
            hasZ: true,
            returnGeometry: true
        };

        uamLyr.queryFeatures(query)
            .then((results) => {
                const uniqueRoutes = new Set();
                for (let feature of results.features) {
                    const routeName = feature.attributes.route_name;
                    if(!uniqueRoutes.has(routeName)) {
                        uniqueRoutes.add(routeName);

                        $("#existing-routes").append(
                            "<calcite-list-item value='" + feature.attributes.OBJECTID + "' label='" + feature.attributes.route_name + "' description='Distance: " + feature.attributes.distance + " nautical miles'></calcite-list-item>"
                        );
                    }
                }
                $("#existing-routes")[0].loading = false;
            });
    }

    function updateRenderer(objectId, routeSelected) {
        let lineColor, geom, routeBufferName;
    }

    return {
        nextTableRow: nextTableRow,
        drawPrelimPath: drawPrelimPath,
        saveNewRoute: saveNewRoute,
        populateExistingRoutes: populateExistingRoutes,
        saveRouteEdits: saveRouteEdits
    }
})
